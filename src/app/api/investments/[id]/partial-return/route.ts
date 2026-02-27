import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { resolveActorUserId } from '@/lib/actor';

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const session = await getServerSession(authOptions);
        if (!session || (session.user.role !== 'SUPER_ADMIN' && session.user.role !== 'ADMIN')) {
            return NextResponse.json({ success: false, error: 'Unauthorized.' }, { status: 403 });
        }

        const { id } = await params;
        const body = await request.json();
        const { amount, holderId, date, description } = body;

        const normalizedAmount = parseFloat(amount);
        if (isNaN(normalizedAmount) || normalizedAmount <= 0) {
            return NextResponse.json({ success: false, error: 'Invalid amount' }, { status: 400 });
        }

        const actorUserId = await resolveActorUserId(session.user);
        const returnDate = new Date(date || new Date());

        const investment = await prisma.investment.findUnique({
            where: { id },
            include: {
                shareholders: true,
            },
        });

        if (!investment) {
            return NextResponse.json({ success: false, error: 'Investment not found' }, { status: 404 });
        }

        if (investment.status !== 'ACTIVE') {
            return NextResponse.json({ success: false, error: 'Cannot partially return a closed investment' }, { status: 400 });
        }

        if (normalizedAmount > investment.synerzyCapital) {
            return NextResponse.json({ success: false, error: 'Return amount cannot exceed current synerzy capital' }, { status: 400 });
        }

        // Process transaction
        const updatedInvestment = await prisma.$transaction(async (tx) => {
            // 1. Create HolderTransaction IN
            await tx.holderTransaction.create({
                data: {
                    holderId,
                    transactionType: 'INVESTMENT_RETURN_IN',
                    direction: 'IN',
                    amount: normalizedAmount,
                    description: description || `Partial capital return from ${investment.investmentNumber}`,
                    referenceType: 'INVESTMENT',
                    referenceId: investment.id,
                    transactionDate: returnDate,
                    createdBy: actorUserId,
                },
            });

            // 2. Update Investment totals
            const newSynerzyCapital = investment.synerzyCapital - normalizedAmount;
            const newTotalAssetValue = investment.totalAssetValue - normalizedAmount;
            // Handle edge case where totalAssetValue drops to 0 across all shareholders, to prevent division by zero
            const newOwnershipPct = newTotalAssetValue > 0 ? (newSynerzyCapital / newTotalAssetValue) * 100 : 0;

            const updatedInv = await tx.investment.update({
                where: { id: investment.id },
                data: {
                    synerzyCapital: newSynerzyCapital,
                    totalAssetValue: newTotalAssetValue,
                    synerzyOwnershipPct: newOwnershipPct,
                },
            });

            // 3. Update external shareholder ownership percentages proportionally
            if (investment.shareholders.length > 0 && newTotalAssetValue > 0) {
                for (const sh of investment.shareholders) {
                    const shOwnershipPct = (sh.capitalContributed / newTotalAssetValue) * 100;
                    await tx.investmentShareholder.update({
                        where: { id: sh.id },
                        data: { ownershipPct: shOwnershipPct },
                    });
                }
            }

            return updatedInv;
        });

        return NextResponse.json({ success: true, data: updatedInvestment });
    } catch (error: any) {
        console.error('Partial return error:', error);
        return NextResponse.json({ success: false, error: error.message || 'Failed to process partial return' }, { status: 500 });
    }
}
