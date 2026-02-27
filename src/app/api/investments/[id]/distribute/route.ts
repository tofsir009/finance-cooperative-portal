import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { resolveActorUserId, resolveAuditActorId } from '@/lib/actor';

// POST /api/investments/[id]/distribute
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

    const body = await request.json();
    const { distributionMonth, destinationHolderId, destinationEntityId, reinvestSynerzyShare } = body;
    const validDestEntity = (destinationEntityId && destinationEntityId !== "none" && destinationEntityId.trim() !== "") ? destinationEntityId : null;
    if (!distributionMonth || (!destinationHolderId && !reinvestSynerzyShare)) {
      return NextResponse.json(
        { success: false, error: 'distributionMonth and either destinationHolderId or reinvestSynerzyShare required' },
        { status: 400 }
      );
    }

    const investment = await prisma.investment.findUnique({
      where: { id },
      include: { shareholders: true },
    });

    if (!investment) {
      return NextResponse.json({ success: false, error: 'Investment not found' }, { status: 404 });
    }
    if (investment.model !== 'RECURRING') {
      return NextResponse.json(
        { success: false, error: 'Only recurring investments can distribute monthly profit' },
        { status: 400 }
      );
    }

    const monthDate = new Date(distributionMonth);
    const monthStart = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1);

    const existing = await prisma.investmentProfitDistribution.findUnique({
      where: { investmentId_distributionMonth: { investmentId: id, distributionMonth: monthStart } },
    });
    if (existing) {
      const month = monthStart.toLocaleString('en-US', { month: 'long', year: 'numeric' });
      return NextResponse.json(
        {
          success: false,
          error: `${month} profit already distributed on ${new Date(existing.distributedAt).toLocaleDateString()}.`,
        },
        { status: 400 }
      );
    }

    const entries = await prisma.investmentEntry.findMany({
      where: { investmentId: id, entryMonth: monthStart, deletedAt: null },
    });

    const totalIncome = entries
      .filter((entry) => entry.entryType === 'INCOME')
      .reduce((sum, entry) => sum + entry.amount, 0);
    const totalExpenses = entries
      .filter((entry) => entry.entryType === 'EXPENSE')
      .reduce((sum, entry) => sum + entry.amount, 0);
    const netProfit = totalIncome - totalExpenses;

    const synerzyShare = netProfit * (investment.synerzyOwnershipPct / 100);
    const emergencyFundCut = synerzyShare > 0 ? synerzyShare * 0.10 : 0;
    const synerzyNetToFund = synerzyShare - emergencyFundCut;

    const shareholderPayouts: { shareholder: string; profitShare: number }[] = investment.shareholders
      .filter((shareholder) => shareholder.ownershipPct > 0)
      .map((shareholder) => ({
        shareholder: shareholder.investorName,
        profitShare: netProfit * (shareholder.ownershipPct / 100),
      }));

    const distribution = await prisma.$transaction(async (tx) => {
      // If reinvesting profit back into the investment, no holder needed
      // But if distributing to a holder and there's a loss, validate balance
      if (!reinvestSynerzyShare && synerzyNetToFund < 0 && destinationHolderId) {
        const holder = await tx.holder.findUnique({
          where: { id: destinationHolderId },
          include: { holderTransactions: true },
        });
        if (!holder) {
          throw new Error('Destination holder not found');
        }
        const holderBalance = holder.holderTransactions.reduce(
          (sum, transaction) => sum + (transaction.direction === 'IN' ? transaction.amount : -transaction.amount),
          0
        );
        if (holderBalance < Math.abs(synerzyNetToFund)) {
          throw new Error('Insufficient destination holder balance to absorb loss distribution');
        }
      }

      const createdDistribution = await tx.investmentProfitDistribution.create({
        data: {
          investmentId: id,
          distributionMonth: monthStart,
          totalIncome,
          totalExpenses,
          netProfit,
          synerzyShare,
          emergencyFundCut,
          synerzyNetToFund,
          destinationHolderId: reinvestSynerzyShare ? null : destinationHolderId,
          destinationEntityId: reinvestSynerzyShare ? null : validDestEntity,
          distributedById: actorUserId,
        },
      });

      if (reinvestSynerzyShare && synerzyNetToFund > 0) {
        // Reinvest Synerzy's net profit back into this investment's capital
        await tx.investment.update({
          where: { id },
          data: {
            synerzyCapital: { increment: synerzyNetToFund },
            totalAssetValue: { increment: synerzyNetToFund },
          },
        });
        // Also update the funding record if it exists (add to the primary holder's funding)
        // Create an internal reinvestment marker in audit log below
      } else if (synerzyNetToFund !== 0 && destinationHolderId) {
        const holderTx = await tx.holderTransaction.create({
          data: {
            holderId: destinationHolderId,
            transactionType: synerzyNetToFund > 0 ? 'RECURRING_PROFIT_IN' : 'INVESTMENT_OUT',
            direction: synerzyNetToFund > 0 ? 'IN' : 'OUT',
            amount: Math.abs(synerzyNetToFund),
            description:
              synerzyNetToFund > 0
                ? `Profit distribution from ${investment.title} - ${monthStart.toLocaleString('en-US', { month: 'long', year: 'numeric' })}`
                : `Loss distribution adjustment from ${investment.title} - ${monthStart.toLocaleString('en-US', { month: 'long', year: 'numeric' })}`,
            referenceType: 'investment_profit_distribution',
            referenceId: createdDistribution.id,
            transactionDate: new Date(),
            createdBy: actorUserId,
            otherEntityId: validDestEntity,
          },
        });

        await tx.investmentProfitDistribution.update({
          where: { id: createdDistribution.id },
          data: { holderTransactionId: holderTx.id },
        });
      }

      if (emergencyFundCut > 0) {
        const emrgTx = await tx.emergencyFundTransaction.create({
          data: {
            transactionType: 'CREDIT',
            amount: emergencyFundCut,
            description: `10% emergency fund from ${investment.title} - ${monthStart.toLocaleString('en-US', { month: 'long', year: 'numeric' })}`,
            referenceType: 'investment_profit_distribution',
            referenceId: createdDistribution.id,
            transactionDate: new Date(),
            createdById: actorUserId,
          },
        });

        await tx.investmentProfitDistribution.update({
          where: { id: createdDistribution.id },
          data: { emrgFundTransactionId: emrgTx.id },
        });

        await tx.investment.update({
          where: { id },
          data: { emergencyFundTotal: { increment: emergencyFundCut } },
        });
      }

      for (const shareholder of investment.shareholders) {
        if (shareholder.ownershipPct <= 0) continue;

        const profitShare = netProfit * (shareholder.ownershipPct / 100);
        await tx.investmentShareholderPayout.create({
          data: {
            distributionId: createdDistribution.id,
            shareholderId: shareholder.id,
            profitShare,
          },
        });
        await tx.investmentShareholder.update({
          where: { id: shareholder.id },
          data:
            profitShare >= 0
              ? { totalProfitReceived: { increment: profitShare } }
              : { totalLossAbsorbed: { increment: Math.abs(profitShare) } },
        });
      }

      await tx.auditLog.create({
        data: {
          actorType: 'user',
          actorId: auditActorId,
          actorName: session.user.name || '',
          actorRole: session.user.role,
          action: 'profit_distributed',
          entityType: 'investment',
          entityId: id,
          entityDescription: investment.title,
          afterValue: JSON.stringify({ netProfit, synerzyNetToFund, emergencyFundCut }),
        },
      });

      return createdDistribution;
    });

    return NextResponse.json({
      success: true,
      data: { distribution, synerzyNetToFund, emergencyFundCut, shareholderPayouts },
    });
  } catch (error) {
    console.error('Distribute profit error:', error);
    if (
      error instanceof Error &&
      error.message === 'Insufficient destination holder balance to absorb loss distribution'
    ) {
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }
    return NextResponse.json({ success: false, error: 'Failed to distribute profit' }, { status: 500 });
  }
}
