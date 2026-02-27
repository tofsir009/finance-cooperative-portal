import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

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

    const transactions = await prisma.holderTransaction.findMany({
      where: { holderId: id },
      orderBy: { transactionDate: 'desc' },
      take: 50,
    });

    // Calculate running balance
    let runningBalance = 0;
    const transactionsWithBalance = transactions.reverse().map((tx) => {
      runningBalance += tx.direction === 'IN' ? tx.amount : -tx.amount;
      return {
        ...tx,
        runningBalance,
      };
    });

    return NextResponse.json({ 
      success: true, 
      data: transactionsWithBalance.reverse() 
    });
  } catch (error) {
    console.error('Get transactions error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch transactions' },
      { status: 500 }
    );
  }
}
