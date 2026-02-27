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

    const member = await prisma.user.findUnique({
      where: { id },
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

    // Calculate Due based on Founding Month (Feb 2025)
    const foundingMonth = new Date('2025-02-01');
    const now = new Date();
    const monthsSince = (now.getFullYear() - foundingMonth.getFullYear()) * 12 + (now.getMonth() - foundingMonth.getMonth()) + 1;
    const totalMonths = Math.max(0, monthsSince); // 0 before Feb 2025

    const calculatedTotalDue = totalMonths > 0
      ? (3000 * member.sharesCount) + (Math.max(0, totalMonths - 1) * 2000 * member.sharesCount)
      : 0;

    const finesOutstanding = member.fines
      .filter((fine) => fine.status === 'ACTIVE')
      .reduce((sum, fine) => sum + fine.fineAmount, 0);
    const activeLoans = member.loans
      .filter((loan) => loan.status === 'ACTIVE' || loan.status === 'OVERDUE')
      .map((loan) => ({
        id: loan.id,
        amount: loan.amount,
        repaid: loan.amountRepaid,
        dueDate: loan.dueDate,
        outstanding: Math.max(0, loan.amount - loan.amountRepaid),
      }));

    return NextResponse.json({
      success: true,
      data: {
        memberId: member.memberId,
        nameEnglish: member.nameEnglish,
        sharesCount: member.sharesCount,
        status: member.status,
        totalContributed,
        totalDue: calculatedTotalDue,
        outstandingContributions: Math.max(0, calculatedTotalDue - totalContributed),
        finesOutstanding,
        activeLoans,
      },
    });
  } catch (error) {
    console.error('Member dashboard error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch member dashboard' }, { status: 500 });
  }
}
