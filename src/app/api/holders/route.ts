import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const holders = await prisma.holder.findMany({
      orderBy: { sortOrder: 'asc' },
      include: {
        holderTransactions: true,
      },
    });

    const holdersWithBalance = holders.map((holder) => {
      const balance = holder.holderTransactions.reduce((sum, tx) => {
        return sum + (tx.direction === 'IN' ? tx.amount : -tx.amount);
      }, 0);
      return {
        id: holder.id,
        holderCode: holder.holderCode,
        holderName: holder.holderName,
        holderType: holder.holderType,
        isActive: holder.isActive,
        balance,
        holderTransactions: holder.holderTransactions,
      };
    });

    return NextResponse.json({ success: true, data: holdersWithBalance });
  } catch (error) {
    console.error('Get holders error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch holders' }, { status: 500 });
  }
}
