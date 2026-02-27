import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { z } from 'zod';
import { resolveActorUserId } from '@/lib/actor';

const releaseSchema = z.object({
    holderId: z.string().min(1),
});

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const { id } = await params;
        const session = await getServerSession(authOptions);
        if (!session || session.user.role !== 'SUPER_ADMIN') {
            return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
        }

        const body = await request.json();
        const parsed = releaseSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json({ success: false, error: 'Invalid payload' }, { status: 400 });
        }

        const { holderId } = parsed.data;
        const actorUserId = await resolveActorUserId(session.user);

        // Fetch member and their contributions
        const member = await prisma.user.findUnique({
            where: { id },
            include: {
                contributions: true,
            },
        });

        if (!member) {
            return NextResponse.json({ success: false, error: 'Member not found' }, { status: 404 });
        }

        if (member.status === 'RELEASED') {
            return NextResponse.json({ success: false, error: 'Member is already released' }, { status: 400 });
        }

        // Verify Holder has enough balance for the 80% return
        const holder = await prisma.holder.findFirst({
            where: { id: holderId, isActive: true },
            include: { holderTransactions: true },
        });

        if (!holder) {
            return NextResponse.json({ success: false, error: 'Selected holder account not found' }, { status: 404 });
        }

        const holderBalance = holder.holderTransactions.reduce((sum, tx) => {
            return sum + (tx.direction === 'IN' ? tx.amount : -tx.amount);
        }, 0);

        const totalDeposit = member.contributions.reduce((sum, c) => sum + c.amountPaid, 0);
        const returnAmount = totalDeposit * 0.8;
        const keptAmount = totalDeposit * 0.2;

        if (totalDeposit === 0) {
            return NextResponse.json({ success: false, error: 'Member has no deposit to release' }, { status: 400 });
        }

        if (holderBalance < returnAmount) {
            return NextResponse.json({ success: false, error: `Insufficient holder balance to return ${returnAmount}` }, { status: 400 });
        }

        await prisma.$transaction(async (tx) => {
            // 1. Update member status
            await tx.user.update({
                where: { id },
                data: { status: 'RELEASED' },
            });

            // 1. Log the expense
            const expense = await tx.organizationalExpense.create({
                data: {
                    expenseName: `${member.nameEnglish}_release`,
                    amount: returnAmount,
                    expenseDate: new Date(),
                    description: `80% deposit return for released member (Total Deposit: ${totalDeposit}, Kept 20%: ${keptAmount})`,
                    holderId,
                    createdById: actorUserId,
                },
            });

            // 2. Reduce holder balance (OUT)
            await tx.holderTransaction.create({
                data: {
                    holderId,
                    amount: returnAmount,
                    direction: 'OUT',
                    transactionType: 'EXPENSE_OUT',
                    description: `Return 80% of deposit for releasing member: ${member.nameEnglish}`,
                    transactionDate: new Date(),
                    referenceType: 'OrganizationalExpense',
                    referenceId: expense.id,
                    createdBy: actorUserId,
                },
            });

            // Kept 20% implicitly remains in the organization's balances as it was never paid out. 
            // It turns from "liability" (member equity) to Synerzy "asset/income" but logically we don't need a DB entry for equity swap unless ledger requires it.
        });

        return NextResponse.json({ success: true, data: { returnAmount, keptAmount } });
    } catch (error) {
        console.error('Release member error:', error);
        return NextResponse.json({ success: false, error: 'Failed to release member' }, { status: 500 });
    }
}
