import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const members = await prisma.user.findMany({
      where: { status: 'ACTIVE', deletedAt: null },
      select: {
        id: true,
        memberId: true,
        nameEnglish: true,
        email: true,
        role: true,
        status: true,
      },
      orderBy: { nameEnglish: 'asc' },
    });

    return NextResponse.json({ success: true, data: members });
  } catch (error) {
    console.error('Eligible members error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch eligible members' }, { status: 500 });
  }
}
