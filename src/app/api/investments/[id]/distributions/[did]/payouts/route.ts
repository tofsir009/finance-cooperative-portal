import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; did: string }> }
) {
  try {
    const { id, did } = await params;
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const distribution = await prisma.investmentProfitDistribution.findFirst({
      where: { id: did, investmentId: id },
      select: { id: true },
    });
    if (!distribution) {
      return NextResponse.json({ success: false, error: 'Distribution not found' }, { status: 404 });
    }

    const payouts = await prisma.investmentShareholderPayout.findMany({
      where: { distributionId: did },
      include: { shareholder: true },
      orderBy: { createdAt: 'asc' },
    });

    return NextResponse.json({ success: true, data: payouts });
  } catch (error) {
    console.error('Get payouts error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch payouts' }, { status: 500 });
  }
}
