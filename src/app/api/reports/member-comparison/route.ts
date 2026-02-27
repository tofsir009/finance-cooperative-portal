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

    const members = await prisma.user.findMany({
      where: { deletedAt: null },
      include: {
        contributions: true,
        fines: true,
        loans: true,
      },
      orderBy: { memberId: 'asc' },
    });

    const data = members.map((member) => {
      const totalContributed = member.contributions.reduce((sum, c) => sum + c.amountPaid, 0);
      const totalDue = member.contributions.reduce((sum, c) => sum + c.amountDue, 0);
      const activeFines = member.fines
        .filter((fine) => fine.status === 'ACTIVE')
        .reduce((sum, fine) => sum + fine.fineAmount, 0);
      const activeLoanOutstanding = member.loans
        .filter((loan) => loan.status === 'ACTIVE' || loan.status === 'OVERDUE')
        .reduce((sum, loan) => sum + Math.max(0, loan.amount - loan.amountRepaid), 0);

      return {
        memberId: member.memberId,
        nameEnglish: member.nameEnglish,
        sharesCount: member.sharesCount,
        status: member.status,
        totalContributed,
        outstandingContributions: Math.max(0, totalDue - totalContributed),
        activeFines,
        activeLoanOutstanding,
      };
    });

    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error('Member comparison report error:', error);
    return NextResponse.json({ success: false, error: 'Failed to generate report' }, { status: 500 });
  }
}
