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

    const memberId = request.nextUrl.searchParams.get('memberId') ?? undefined;
    const status = request.nextUrl.searchParams.get('status') ?? undefined;

    const fines = await prisma.fine.findMany({
      where: {
        memberId,
        status: status as any,
      },
      include: {
        member: { select: { id: true, memberId: true, nameEnglish: true } },
        cycle: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({ success: true, data: fines });
  } catch (error) {
    console.error('Get fines error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch fines' }, { status: 500 });
  }
}
