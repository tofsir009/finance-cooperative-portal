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

    const loans = await prisma.loan.findMany({
      where: { memberId: id },
      include: {
        fromHolder: true,
        repayments: { include: { toHolder: true }, orderBy: { repaymentDate: 'desc' } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({ success: true, data: loans });
  } catch (error) {
    console.error('Member loans error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch loans' }, { status: 500 });
  }
}
