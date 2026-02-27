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

    const distributions = await prisma.investmentProfitDistribution.findMany({
      where: { investmentId: id },
      orderBy: { distributionMonth: 'desc' },
    });

    return NextResponse.json({ success: true, data: distributions });
  } catch (error) {
    console.error('Get distributions error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch distributions' }, { status: 500 });
  }
}
