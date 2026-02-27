import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const updated = await prisma.user.update({
      where: { id },
      data: {
        status: 'ACTIVE',
        restrictionReason: null,
        restrictedAt: null,
        restrictedBy: null,
      },
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    console.error('Unrestrict member error:', error);
    return NextResponse.json({ success: false, error: 'Failed to unrestrict member' }, { status: 500 });
  }
}
