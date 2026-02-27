import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const close = typeof body.close === 'boolean' ? body.close : true;

    const updated = await prisma.discussion.update({
      where: { id },
      data: {
        isClosed: close,
        closedAt: close ? new Date() : null,
        closedById: close ? session.user.id : null,
      },
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    console.error('Stop discussion error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to update discussion status' },
      { status: 500 }
    );
  }
}
