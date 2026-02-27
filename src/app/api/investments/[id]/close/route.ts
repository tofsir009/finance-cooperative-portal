import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { resolveActorUserId, resolveAuditActorId } from '@/lib/actor';
import { notifyUsers, getAllActiveMemberIds } from '@/lib/notifications';

// POST /api/investments/[id]/close
export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const { id } = await params;
        const session = await getServerSession(authOptions);
        if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'SUPER_ADMIN')) {
            return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
        }
        const actorUserId = await resolveActorUserId(session.user);
        const auditActorId = resolveAuditActorId(session.user);

        const { finalSalePrice, closeDate, destinationHolderId } = await request.json();
        const parsedSalePrice = Number(finalSalePrice);
        if (!Number.isFinite(parsedSalePrice) || parsedSalePrice <= 0 || !destinationHolderId) {
            return NextResponse.json({ success: false, error: 'finalSalePrice and destinationHolderId are required' }, { status: 400 });
        }

        const investment = await prisma.investment.findUnique({
            where: { id },
            include: { shareholders: true, entries: { where: { deletedAt: null } } },
        });

        if (!investment) return NextResponse.json({ success: false, error: 'Investment not found' }, { status: 404 });
        if (investment.status === 'CLOSED') {
            return NextResponse.json({ success: false, error: 'Investment already closed' }, { status: 400 });
        }

        const totalIncome = investment.entries.filter(e => e.entryType === 'INCOME').reduce((s, e) => s + e.amount, 0);
        const totalExpenses = investment.entries.filter(e => e.entryType === 'EXPENSE').reduce((s, e) => s + e.amount, 0);

        // P&L: Return - AssetValue + Income - Expenses
        const profitLoss = parsedSalePrice - investment.totalAssetValue + totalIncome - totalExpenses;

        const synerzyProfit = profitLoss * (investment.synerzyOwnershipPct / 100);
        const emergencyCut = synerzyProfit > 0 ? synerzyProfit * 0.10 : 0;
        const synerzyNet = synerzyProfit - emergencyCut;
        const closeAt = closeDate ? new Date(closeDate) : new Date();

        // Calculate shareholder payouts (display guidance for physical settlement)
        const shareholderResults = investment.shareholders.map((sh) => ({
            name: sh.investorName,
            capitalReturn: sh.capitalContributed,
            profitShare: profitLoss * (sh.ownershipPct / 100),
            total: sh.capitalContributed + profitLoss * (sh.ownershipPct / 100),
        }));

        const synerzyReturnTotal = investment.synerzyCapital + synerzyNet;

        await prisma.$transaction(async (tx) => {
            if (synerzyReturnTotal !== 0) {
                if (synerzyReturnTotal < 0) {
                    const holder = await tx.holder.findUnique({
                        where: { id: destinationHolderId },
                        include: { holderTransactions: true },
                    });
                    if (!holder) {
                        throw new Error('Destination holder not found');
                    }
                    const holderBalance = holder.holderTransactions.reduce(
                        (sum, transaction) =>
                            sum + (transaction.direction === 'IN' ? transaction.amount : -transaction.amount),
                        0
                    );
                    if (holderBalance < Math.abs(synerzyReturnTotal)) {
                        throw new Error('Insufficient destination holder balance to absorb loss');
                    }
                }

                await tx.holderTransaction.create({
                    data: {
                        holderId: destinationHolderId,
                        transactionType: synerzyReturnTotal > 0 ? 'INVESTMENT_RETURN_IN' : 'INVESTMENT_OUT',
                        direction: synerzyReturnTotal > 0 ? 'IN' : 'OUT',
                        amount: Math.abs(synerzyReturnTotal),
                        description:
                            synerzyReturnTotal > 0
                                ? `Investment close return (Capital + Profit): ${investment.title}`
                                : `Investment close loss adjustment: ${investment.title}`,
                        referenceType: 'investment',
                        referenceId: id,
                        transactionDate: closeAt,
                        createdBy: actorUserId,
                    },
                });
            }

            if (emergencyCut > 0) {
                await tx.emergencyFundTransaction.create({
                    data: {
                        transactionType: 'CREDIT',
                        amount: emergencyCut,
                        description: `10% of profit from investment close: ${investment.title}`,
                        referenceType: 'investment',
                        referenceId: id,
                        transactionDate: closeAt,
                        createdById: actorUserId,
                    },
                });
            }

            await tx.investment.update({
                where: { id },
                data: {
                    status: 'CLOSED',
                    finalSalePrice: parsedSalePrice,
                    lifetimeProfitLoss: profitLoss,
                    closeDate: closeAt,
                    closedById: actorUserId,
                    emergencyFundTotal: { increment: emergencyCut },
                },
            });

            for (const sh of investment.shareholders) {
                const shareResult = profitLoss * (sh.ownershipPct / 100);
                await tx.investmentShareholder.update({
                    where: { id: sh.id },
                    data:
                        shareResult >= 0
                            ? { totalProfitReceived: { increment: shareResult } }
                            : { totalLossAbsorbed: { increment: Math.abs(shareResult) } },
                });
            }

            await tx.auditLog.create({
                data: {
                    actorType: 'user',
                    actorId: auditActorId,
                    actorName: session.user.name || '',
                    actorRole: session.user.role,
                    action: 'investment_closed',
                    entityType: 'investment',
                    entityId: id,
                    entityDescription: investment.title,
                    afterValue: JSON.stringify({ finalSalePrice: parsedSalePrice, profitLoss, synerzyNet, emergencyCut }),
                },
            });
        });

        // Fire-and-forget: notify all active members about investment closed
        getAllActiveMemberIds(prisma)
          .then((ids) =>
            notifyUsers(prisma, ids, {
              title: 'Investment Closed',
              body: `${investment.investmentNumber}: ${investment.title} has been closed`,
              notificationType: 'INVESTMENT_CLOSED',
              referenceType: 'investment',
              referenceId: id,
            })
          )
          .catch((e) => console.error('Notify investment close error:', e));

        return NextResponse.json({
            success: true,
            data: { profitLoss, synerzyNet, emergencyCut, shareholderResults },
        });
    } catch (error) {
        console.error('Close investment error:', error);
        return NextResponse.json({ success: false, error: 'Failed to close investment' }, { status: 500 });
    }
}
