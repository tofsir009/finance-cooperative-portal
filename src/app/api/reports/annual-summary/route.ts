import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const year = Number(request.nextUrl.searchParams.get('year') ?? new Date().getFullYear());
    const start = new Date(year, 0, 1);
    const end = new Date(year + 1, 0, 1);

    const [
      contributions,
      extraPayments,
      expenses,
      transfersApproved,
      investmentDistributions,
      emrgTx,
      loansIssued,
      repayments,
    ] = await Promise.all([
      prisma.contribution.aggregate({
        where: { paymentDate: { gte: start, lt: end } },
        _sum: { amountPaid: true },
      }),
      prisma.extraPayment.aggregate({
        where: { paymentDate: { gte: start, lt: end } },
        _sum: { amount: true },
      }),
      prisma.organizationalExpense.aggregate({
        where: { expenseDate: { gte: start, lt: end }, deletedAt: null },
        _sum: { amount: true },
      }),
      prisma.transfer.aggregate({
        where: { transferDate: { gte: start, lt: end }, status: 'APPROVED' },
        _sum: { amount: true },
      }),
      prisma.investmentProfitDistribution.aggregate({
        where: { distributedAt: { gte: start, lt: end } },
        _sum: { netProfit: true, synerzyNetToFund: true, emergencyFundCut: true },
      }),
      prisma.emergencyFundTransaction.findMany({
        where: { transactionDate: { gte: start, lt: end } },
      }),
      prisma.loan.aggregate({
        where: { issuedDate: { gte: start, lt: end } },
        _sum: { amount: true },
      }),
      prisma.loanRepayment.aggregate({
        where: { repaymentDate: { gte: start, lt: end } },
        _sum: { amount: true },
      }),
    ]);

    const emergencyCredit = emrgTx
      .filter((tx) => tx.transactionType === 'CREDIT')
      .reduce((sum, tx) => sum + tx.amount, 0);
    const emergencyDebit = emrgTx
      .filter((tx) => tx.transactionType === 'DEBIT')
      .reduce((sum, tx) => sum + tx.amount, 0);

    return NextResponse.json({
      success: true,
      data: {
        year,
        contributions: contributions._sum.amountPaid ?? 0,
        extraPayments: extraPayments._sum.amount ?? 0,
        expenses: expenses._sum.amount ?? 0,
        approvedTransfers: transfersApproved._sum.amount ?? 0,
        investmentNetProfit: investmentDistributions._sum.netProfit ?? 0,
        synerzyNetToFund: investmentDistributions._sum.synerzyNetToFund ?? 0,
        emergencyFundCutFromInvestments: investmentDistributions._sum.emergencyFundCut ?? 0,
        emergencyFundCredit: emergencyCredit,
        emergencyFundDebit: emergencyDebit,
        loansIssued: loansIssued._sum.amount ?? 0,
        loanRepayments: repayments._sum.amount ?? 0,
      },
    });
  } catch (error) {
    console.error('Annual summary report error:', error);
    return NextResponse.json({ success: false, error: 'Failed to generate report' }, { status: 500 });
  }
}
