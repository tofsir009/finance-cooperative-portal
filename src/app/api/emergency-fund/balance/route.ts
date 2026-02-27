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

    const txs = await prisma.emergencyFundTransaction.findMany();
    const balance = txs.reduce((sum, tx) => {
      return sum + (tx.transactionType === 'CREDIT' ? tx.amount : -tx.amount);
    }, 0);

    return NextResponse.json({ success: true, data: { balance } });
  } catch (error) {
    console.error('Emergency fund balance error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch emergency balance' }, { status: 500 });
  }
}
