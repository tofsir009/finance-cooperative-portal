import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const revalidate = 60; // Cache for 60 seconds (ISR)

export async function GET(request: NextRequest) {
  try {
    // Run independent queries in parallel for performance
    const [
      holders,
      memberCount,
      activeInvestmentsFull,
      closedInvestments,
      emrgTransactions,
      currentCycle,
      recentTxs,
      membersWithDue,
      loanAgg,
    ] = await Promise.all([
      // Holders with balances
      prisma.holder.findMany({
        orderBy: { sortOrder: 'asc' },
        include: { holderTransactions: true },
      }),
      // Total Active Shares (for precise target calculation)
      prisma.user.aggregate({
        where: { deletedAt: null, status: 'ACTIVE' },
        _count: { id: true },
        _sum: { sharesCount: true }
      }),
      // Active investments with entries for P&L computation
      prisma.investment.findMany({
        where: { status: 'ACTIVE', deletedAt: null },
        select: {
          id: true,
          investmentNumber: true,
          title: true,
          category: true,
          totalAssetValue: true,
          synerzyCapital: true,
          synerzyOwnershipPct: true,
          startDate: true,
          status: true,
          entries: {
            where: { deletedAt: null },
            select: { entryType: true, amount: true },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      // Closed investments with realized P&L
      prisma.investment.findMany({
        where: { status: 'CLOSED', deletedAt: null },
        select: {
          id: true,
          investmentNumber: true,
          title: true,
          synerzyCapital: true,
          lifetimeProfitLoss: true,
          closeDate: true,
        },
        orderBy: { closeDate: 'desc' },
      }),
      // Emergency fund
      prisma.emergencyFundTransaction.findMany(),
      // Current cycle contributions
      prisma.contributionCycle.findUnique({
        where: {
          cycleMonth: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
        },
        include: { contributions: true },
      }),
      // Recent transactions
      prisma.holderTransaction.findMany({
        take: 10,
        orderBy: { createdAt: 'desc' },
        include: { holder: true },
      }),
      // Members with contribution data for due-amount drill-down
      prisma.user.findMany({
        where: { deletedAt: null },
        select: {
          id: true,
          memberId: true,
          nameEnglish: true,
          status: true,
          sharesCount: true,
          contributions: {
            select: { amountDue: true, amountPaid: true },
          },
        },
      }),
      // Loan aggregates
      prisma.loan.aggregate({
        where: { status: { in: ['ACTIVE', 'OVERDUE'] } },
        _sum: { amount: true, amountRepaid: true },
        _count: true,
      }),
    ]);

    // Calculate holder balances
    const holderBalances = holders.map((holder) => {
      const balance = holder.holderTransactions.reduce((sum, tx) => {
        return sum + (tx.direction === 'IN' ? tx.amount : -tx.amount);
      }, 0);
      return {
        id: holder.id,
        code: holder.holderCode,
        name: holder.holderName,
        type: holder.holderType,
        balance,
      };
    });

    const totalBalance = holderBalances.reduce((sum, h) => sum + h.balance, 0);
    const totalInvested = activeInvestmentsFull.reduce((sum, inv) => sum + inv.totalAssetValue, 0);

    const emergencyFund = emrgTransactions.reduce((sum, tx) => {
      return sum + (tx.transactionType === 'CREDIT' ? tx.amount : -tx.amount);
    }, 0);

    // Build member due list for drill-down
    const memberDueList = membersWithDue
      .map((m) => {
        const totalPaid = m.contributions.reduce((s, c) => s + c.amountPaid, 0);

        const foundingMonth = new Date('2025-02-01');
        const now = new Date();
        const monthsSince = (now.getFullYear() - foundingMonth.getFullYear()) * 12 + (now.getMonth() - foundingMonth.getMonth()) + 1;
        const totalMonths = Math.max(0, monthsSince); // 0 before Feb 2025

        const calculatedTotalDue = totalMonths > 0
          ? (3000 * m.sharesCount) + (Math.max(0, totalMonths - 1) * 2000 * m.sharesCount)
          : 0;

        const dueAmount = Math.max(0, calculatedTotalDue - totalPaid);
        return {
          id: m.id,
          memberId: m.memberId,
          nameEnglish: m.nameEnglish,
          status: m.status,
          dueAmount,
        };
      })
      .filter((m) => m.dueAmount > 0)
      .sort((a, b) => b.dueAmount - a.dueAmount);

    const totalDueAmount = memberDueList.reduce((s, m) => s + m.dueAmount, 0);

    // Loan stats
    const activeLoansCount = loanAgg._count;
    const totalLoanOutstanding = Math.max(
      0,
      (loanAgg._sum.amount ?? 0) - (loanAgg._sum.amountRepaid ?? 0)
    );

    // ── P&L Computation ──────────────────────────────────────────────────────

    // Per-investment P&L for active (unrealized)
    const investmentsWithPL = activeInvestmentsFull.map((inv) => {
      const totalIncome = inv.entries
        .filter((e) => e.entryType === 'INCOME')
        .reduce((s, e) => s + e.amount, 0);
      const totalExpenses = inv.entries
        .filter((e) => e.entryType === 'EXPENSE')
        .reduce((s, e) => s + e.amount, 0);
      const netProfitLoss = totalIncome - totalExpenses;
      const plPct = inv.synerzyCapital > 0 ? (netProfitLoss / inv.synerzyCapital) * 100 : 0;
      return {
        id: inv.id,
        investmentNumber: inv.investmentNumber,
        title: inv.title,
        category: inv.category,
        totalAssetValue: inv.totalAssetValue,
        synerzyCapital: inv.synerzyCapital,
        synerzyOwnershipPct: inv.synerzyOwnershipPct,
        startDate: inv.startDate,
        status: inv.status,
        totalIncome,
        totalExpenses,
        netProfitLoss,
        plPct,
      };
    });

    const totalUnrealizedPL = investmentsWithPL.reduce((s, i) => s + i.netProfitLoss, 0);
    const totalRealizedPL = closedInvestments.reduce((s, i) => s + (i.lifetimeProfitLoss ?? 0), 0);

    // investmentsList (shape used by the existing investments sheet — kept unchanged)
    const investmentsList = investmentsWithPL.map(({ totalIncome: _ti, totalExpenses: _te, netProfitLoss: _npl, plPct: _pp, synerzyOwnershipPct: _sop, ...rest }) => rest);

    return NextResponse.json({
      success: true,
      data: {
        totalBalance,
        holderBalances,
        memberCount: memberCount._count.id ?? 0,
        activeInvestmentsCount: activeInvestmentsFull.length,
        totalInvested,
        investmentsList,
        investmentsWithPL,
        closedInvestments,
        totalUnrealizedPL,
        totalRealizedPL,
        emergencyFund,
        totalLiquidFund: totalBalance + emergencyFund,
        totalDueAmount,
        memberDueList,
        activeLoansCount,
        totalLoanOutstanding,
        currentCycle: currentCycle
          ? {
            id: currentCycle.id,
            name: currentCycle.cycleName,
            expected: (memberCount._sum.sharesCount ?? 0) * 2000,
            collected: currentCycle.contributions.reduce((sum, c) => sum + c.amountPaid, 0),
          }
          : null,
        recentTransactions: recentTxs.map((tx) => ({
          id: tx.id,
          type: tx.transactionType,
          amount: tx.amount,
          description: tx.description,
          date: tx.transactionDate,
          holder: tx.holder.holderName,
        })),
      },
    });
  } catch (error) {
    console.error('Dashboard API error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch dashboard data' },
      { status: 500 }
    );
  }
}
