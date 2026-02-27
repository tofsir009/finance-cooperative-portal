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

    const cycle = await prisma.contributionCycle.findUnique({
      where: { id },
      include: {
        contributions: {
          include: {
            member: { select: { id: true, memberId: true, nameEnglish: true, sharesCount: true } },
          },
          orderBy: { member: { nameEnglish: 'asc' } },
        },
      },
    });
    if (!cycle) {
      return NextResponse.json({ success: false, error: 'Cycle not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: cycle });
  } catch (error) {
    console.error('Get cycle error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch cycle' }, { status: 500 });
  }
}
