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

    const now = new Date();
    const month = new Date(now.getFullYear(), now.getMonth(), 1);
    const cycle = await prisma.contributionCycle.findUnique({
      where: { cycleMonth: month },
      include: { contributions: true },
    });
    if (!cycle) {
      return NextResponse.json({ success: true, data: null });
    }

    return NextResponse.json({
      success: true,
      data: {
        id: cycle.id,
        cycleName: cycle.cycleName,
        cycleMonth: cycle.cycleMonth,
        dueDate: cycle.dueDate,
        status: cycle.status,
        expected: cycle.contributions.reduce((sum, c) => sum + c.amountDue, 0),
        collected: cycle.contributions.reduce((sum, c) => sum + c.amountPaid, 0),
      },
    });
  } catch (error) {
    console.error('Current cycle dashboard error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch current cycle' }, { status: 500 });
  }
}
