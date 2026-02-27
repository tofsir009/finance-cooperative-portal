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

    const cycles = await prisma.contributionCycle.findMany({
      orderBy: { cycleMonth: 'desc' },
      include: {
        _count: {
          select: {
            contributions: true,
          },
        },
      },
    });

    return NextResponse.json({ success: true, data: cycles });
  } catch (error) {
    console.error('Get cycles error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch cycles' }, { status: 500 });
  }
}
