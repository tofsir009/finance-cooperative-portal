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
        contributions: {
          include: { cycle: true },
          orderBy: { cycle: { cycleMonth: 'desc' } },
        },
      },
      orderBy: { memberId: 'asc' },
    });

    const data = members.map((member) => {
      const lastPaid = member.contributions.find((c) =>
        c.status === 'PAID' || c.status === 'LATE' || c.status === 'ADVANCE'
      );
      return {
        id: member.id,
        memberId: member.memberId,
        nameEnglish: member.nameEnglish,
        nameBangla: member.nameBangla,
        sharesCount: member.sharesCount,
        status: member.status,
        lastPaidMonth: lastPaid?.cycle.cycleName ?? null,
      };
    });

    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error('Payment member list error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch payment member list' }, { status: 500 });
  }
}
