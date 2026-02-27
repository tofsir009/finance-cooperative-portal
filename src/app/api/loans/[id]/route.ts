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

    const loan = await prisma.loan.findUnique({
      where: { id },
      include: {
        member: true,
        fromHolder: true,
        repayments: { include: { toHolder: true }, orderBy: { repaymentDate: 'desc' } },
      },
    });

    if (!loan) {
      return NextResponse.json({ success: false, error: 'Loan not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: loan });
  } catch (error) {
    console.error('Get loan detail error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch loan' }, { status: 500 });
  }
}
