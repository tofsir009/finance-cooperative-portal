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

    const history = await prisma.roleHistory.findMany({
      include: {
        member: {
          select: {
            id: true,
            memberId: true,
            nameEnglish: true,
            email: true,
          },
        },
      },
      orderBy: { assignedAt: 'desc' },
    });

    return NextResponse.json({ success: true, data: history });
  } catch (error) {
    console.error('Role history error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch role history' }, { status: 500 });
  }
}
