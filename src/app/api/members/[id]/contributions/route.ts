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

    const contributions = await prisma.contribution.findMany({
      where: { memberId: id },
      include: { cycle: true, holder: true },
      orderBy: { cycle: { cycleMonth: 'desc' } },
    });

    return NextResponse.json({ success: true, data: contributions });
  } catch (error) {
    console.error('Member contributions error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch contributions' },
      { status: 500 }
    );
  }
}
