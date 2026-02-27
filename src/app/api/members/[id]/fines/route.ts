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

    const fines = await prisma.fine.findMany({
      where: { memberId: id },
      include: { cycle: true },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json({ success: true, data: fines });
  } catch (error) {
    console.error('Member fines error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch fines' }, { status: 500 });
  }
}
