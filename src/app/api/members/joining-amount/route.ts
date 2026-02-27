import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'SUPER_ADMIN')) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const sharesCountRaw = request.nextUrl.searchParams.get('sharesCount') ?? '1';
    const sharesCount = Number(sharesCountRaw);
    if (!Number.isFinite(sharesCount) || sharesCount < 1 || sharesCount > 2) {
      return NextResponse.json(
        { success: false, error: 'sharesCount must be 1 or 2' },
        { status: 400 }
      );
    }

    const [membersCount, holderTxs, emergencyTxs] = await Promise.all([
      prisma.user.count({
        where: {
          deletedAt: null,
          status: { not: 'CANCELLED' },
        },
      }),
      prisma.holderTransaction.findMany({
        select: { direction: true, amount: true },
      }),
      prisma.emergencyFundTransaction.findMany({
        select: { transactionType: true, amount: true },
      }),
    ]);

    const holderBalance = holderTxs.reduce((sum, tx) => {
      return sum + (tx.direction === 'IN' ? tx.amount : -tx.amount);
    }, 0);

    const emergencyBalance = emergencyTxs.reduce((sum, tx) => {
      return sum + (tx.transactionType === 'CREDIT' ? tx.amount : -tx.amount);
    }, 0);

    const totalCapitalPlusProfit = holderBalance + emergencyBalance;
    const perMemberShare = membersCount > 0 ? totalCapitalPlusProfit / membersCount : 0;
    const joiningAmount = perMemberShare * sharesCount;

    return NextResponse.json({
      success: true,
      data: {
        sharesCount,
        currentMemberCount: membersCount,
        totalCapitalPlusProfit,
        perMemberShare,
        joiningAmount,
        formula: '(current total capital + total accumulated profit) / member count * share count',
      },
    });
  } catch (error) {
    console.error('Joining amount error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to calculate joining amount' },
      { status: 500 }
    );
  }
}
