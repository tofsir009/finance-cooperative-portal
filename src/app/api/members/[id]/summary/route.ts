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

    const member = await prisma.user.findFirst({
      where: { id, deletedAt: null },
      include: {
        contributions: true,
        loans: true,
        fines: true,
      },
    });

    if (!member) {
      return NextResponse.json({ success: false, error: 'Member not found' }, { status: 404 });
    }

    const totalContributed = member.contributions.reduce((sum, c) => sum + c.amountPaid, 0);
    const totalOutstanding = member.contributions.reduce(
      (sum, c) => sum + Math.max(0, c.amountDue - c.amountPaid),
      0
    );
    const activeLoan = member.loans.find(
      (loan) => loan.status === 'ACTIVE' || loan.status === 'OVERDUE'
    );
    const activeFines = member.fines.filter((fine) => fine.status === 'ACTIVE');

    return NextResponse.json({
      success: true,
      data: {
        memberId: member.memberId,
        nameEnglish: member.nameEnglish,
        status: member.status,
        sharesCount: member.sharesCount,
        totalContributed,
        totalOutstanding,
        activeLoanAmount: activeLoan ? activeLoan.amount - activeLoan.amountRepaid : 0,
        activeFines: activeFines.reduce((sum, fine) => sum + fine.fineAmount, 0),
      },
    });
  } catch (error) {
    console.error('Member summary error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch member summary' },
      { status: 500 }
    );
  }
}
