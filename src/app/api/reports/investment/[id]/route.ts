import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const investment = await prisma.investment.findUnique({
      where: { id },
      include: {
        funding: { include: { holder: true } },
        entries: { where: { deletedAt: null }, orderBy: { entryDate: 'asc' } },
        shareholders: true,
        profitDistributions: { orderBy: { distributionMonth: 'asc' } },
      },
    });
    if (!investment) {
      return NextResponse.json({ success: false, error: 'Investment not found' }, { status: 404 });
    }

    const totalIncome = investment.entries
      .filter((entry) => entry.entryType === 'INCOME')
      .reduce((sum, entry) => sum + entry.amount, 0);
    const totalExpenses = investment.entries
      .filter((entry) => entry.entryType === 'EXPENSE')
      .reduce((sum, entry) => sum + entry.amount, 0);
    const pnl = totalIncome - totalExpenses + (investment.finalSalePrice ?? 0) - investment.totalAssetValue;
    const roiPct = investment.totalAssetValue > 0 ? (pnl / investment.totalAssetValue) * 100 : 0;

    return NextResponse.json({
      success: true,
      data: {
        investment,
        totals: {
          totalIncome,
          totalExpenses,
          pnl,
          roiPct,
        },
      },
    });
  } catch (error) {
    console.error('Investment report error:', error);
    return NextResponse.json({ success: false, error: 'Failed to generate report' }, { status: 500 });
  }
}
