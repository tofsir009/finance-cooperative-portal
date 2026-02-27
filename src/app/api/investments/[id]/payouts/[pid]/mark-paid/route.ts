import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { resolveActorUserId } from '@/lib/actor';

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; pid: string }> }
) {
  try {
    const { id, pid } = await params;
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'SUPER_ADMIN')) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
    const actorUserId = await resolveActorUserId(session.user);

    const payout = await prisma.investmentShareholderPayout.findUnique({
      where: { id: pid },
      include: { distribution: true },
    });
    if (!payout || payout.distribution.investmentId !== id) {
      return NextResponse.json({ success: false, error: 'Payout not found' }, { status: 404 });
    }

    const body = await request.json().catch(() => ({}));
    const notes = typeof body.notes === 'string' ? body.notes : undefined;

    const updated = await prisma.investmentShareholderPayout.update({
      where: { id: pid },
      data: {
        isPaidPhysically: true,
        markedPaidById: actorUserId,
        markedPaidAt: new Date(),
        notes,
      },
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    console.error('Mark payout paid error:', error);
    return NextResponse.json({ success: false, error: 'Failed to mark payout paid' }, { status: 500 });
  }
}
