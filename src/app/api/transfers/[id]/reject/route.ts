import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { resolveActorUserId } from '@/lib/actor';

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== 'FINANCE_ADMIN' && session.user.role !== 'SUPER_ADMIN')) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { reason } = body;

    if (!reason) {
      return NextResponse.json({ success: false, error: 'Rejection reason is required' }, { status: 400 });
    }

    const transfer = await prisma.transfer.findUnique({
      where: { id },
    });

    if (!transfer) {
      return NextResponse.json({ success: false, error: 'Transfer not found' }, { status: 404 });
    }

    if (transfer.status !== 'PENDING') {
      return NextResponse.json({ success: false, error: 'Transfer already processed' }, { status: 400 });
    }

    const actorUserId = await resolveActorUserId(session.user);

    const updated = await prisma.transfer.update({
      where: { id },
      data: {
        status: 'REJECTED',
        approvedById: actorUserId,
        rejectionReason: reason,
        actionedAt: new Date(),
      },
    });

    await prisma.notification.create({
      data: {
        recipientId: transfer.initiatedById,
        title: 'Transfer Request Rejected',
        body: `Your transfer request was rejected. Reason: ${reason}`,
        notificationType: 'TRANSFER_REJECTED',
        referenceType: 'transfer',
        referenceId: transfer.id,
      },
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    console.error('Reject transfer error:', error);
    return NextResponse.json({ success: false, error: 'Failed to reject transfer' }, { status: 500 });
  }
}
