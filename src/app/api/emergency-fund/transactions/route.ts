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

    const transactions = await prisma.emergencyFundTransaction.findMany({
      orderBy: { transactionDate: 'desc' },
    });

    return NextResponse.json({ success: true, data: transactions });
  } catch (error) {
    console.error('Emergency fund transactions error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch emergency transactions' }, { status: 500 });
  }
}
