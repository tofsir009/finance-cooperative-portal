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

    const contributions = await prisma.contribution.findMany({
      where: { cycleId: id },
      include: {
        member: { select: { id: true, memberId: true, nameEnglish: true, sharesCount: true } },
        holder: true,
      },
      orderBy: { member: { nameEnglish: 'asc' } },
    });

    return NextResponse.json({ success: true, data: contributions });
  } catch (error) {
    console.error('Get cycle contributions error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch cycle contributions' }, { status: 500 });
  }
}
