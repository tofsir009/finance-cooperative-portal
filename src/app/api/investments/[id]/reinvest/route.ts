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
        const reinvestDate = new Date(date || new Date());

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
            return NextResponse.json({ success: false, error: 'Cannot reinvest in a closed investment' }, { status: 400 });
        }

        // Process transaction
        const updatedInvestment = await prisma.$transaction(async (tx) => {
            // 1. Check holder balance
            const holder = await tx.holder.findUnique({
                where: { id: holderId },
                include: { holderTransactions: true },
            });

            if (!holder) throw new Error('Holder not found');

            const balance = holder.holderTransactions.reduce(
                (sum, transaction) => sum + (transaction.direction === 'IN' ? transaction.amount : -transaction.amount),
                0
            );

            if (balance < normalizedAmount) {
                throw new Error(`Insufficient balance in ${holder.holderName}`);
            }

            // 2. Create HolderTransaction
            const holderTx = await tx.holderTransaction.create({
                data: {
                    holderId,
                    transactionType: 'INVESTMENT_OUT',
                    direction: 'OUT',
                    amount: normalizedAmount,
                    description: description || `Re-investment in ${investment.investmentNumber}`,
                    referenceType: 'INVESTMENT',
                    referenceId: investment.id,
                    transactionDate: reinvestDate,
                    createdBy: actorUserId,
                },
            });

            // 3. Upsert InvestmentFunding
            const existingFunding = await tx.investmentFunding.findUnique({
                where: {
                    investmentId_holderId: {
                        investmentId: investment.id,
                        holderId: holderId,
                    },
                },
            });

            if (existingFunding) {
                await tx.investmentFunding.update({
                    where: { id: existingFunding.id },
                    data: {
                        amount: existingFunding.amount + normalizedAmount,
                    },
                });
            } else {
                await tx.investmentFunding.create({
                    data: {
                        investmentId: investment.id,
                        holderId,
                        amount: normalizedAmount,
                        holderTransactionId: holderTx.id,
                        fundedAt: reinvestDate,
                    },
                });
            }

            // 4. Update Investment totals
            const newSynergyCapital = investment.synerzyCapital + normalizedAmount;
            const newTotalAssetValue = investment.totalAssetValue + normalizedAmount;
            const newOwnershipPct = (newSynergyCapital / newTotalAssetValue) * 100;

            const updatedInv = await tx.investment.update({
                where: { id: investment.id },
                data: {
                    synerzyCapital: newSynergyCapital,
                    totalAssetValue: newTotalAssetValue,
                    synerzyOwnershipPct: newOwnershipPct,
                },
            });

            // 5. Update shareholder ownership percentages proportionally
            // Since synerzy capital increased, shareholder ownership decreases (unless they also reinvested, but this specific route is only for organizational reinvestment).
            if (investment.shareholders.length > 0) {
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
        console.error('Re-investment error:', error);
        return NextResponse.json({ success: false, error: error.message || 'Failed to process reinvestment' }, { status: 500 });
    }
}
