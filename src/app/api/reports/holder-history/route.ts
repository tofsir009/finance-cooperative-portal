import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { parseDateRange } from '@/lib/reports';

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const from = request.nextUrl.searchParams.get('from');
    const to = request.nextUrl.searchParams.get('to');
    const dateRange = parseDateRange(from, to);

    const holders = await prisma.holder.findMany({
      orderBy: { sortOrder: 'asc' },
      include: {
        holderTransactions: {
          where: {
            ...(dateRange ? { transactionDate: dateRange } : {}),
          },
          orderBy: { transactionDate: 'asc' },
        },
      },
    });

    const data = holders.map((holder) => {
      let balance = 0;
      const timeline = holder.holderTransactions.map((tx) => {
        balance += tx.direction === 'IN' ? tx.amount : -tx.amount;
        return {
          id: tx.id,
          date: tx.transactionDate,
          type: tx.transactionType,
          direction: tx.direction,
          amount: tx.amount,
          description: tx.description,
          runningBalance: balance,
        };
      });
      return {
        holderId: holder.id,
        holderName: holder.holderName,
        timeline,
        finalBalance: balance,
      };
    });

    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error('Holder history report error:', error);
    return NextResponse.json({ success: false, error: 'Failed to generate report' }, { status: 500 });
  }
}
