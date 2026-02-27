import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { resolveActorUserId } from '@/lib/actor';
import { notifyUsers, getAdminUserIds } from '@/lib/notifications';

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const transfers = await prisma.transfer.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        fromHolder: true,
        toHolder: true,
        initiatedBy: true,
      },
    });

    return NextResponse.json({ success: true, data: transfers });
  } catch (error) {
    console.error('Get transfers error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch transfers' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'SUPER_ADMIN')) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { fromHolderId, toHolderId, amount, reason, date, fromOtherEntityId, toOtherEntityId } = body;
    const validFromEntity = (fromOtherEntityId && fromOtherEntityId !== "none" && fromOtherEntityId.trim() !== "") ? fromOtherEntityId : null;
    const validToEntity = (toOtherEntityId && toOtherEntityId !== "none" && toOtherEntityId.trim() !== "") ? toOtherEntityId : null;

    if (fromHolderId === toHolderId) {
      return NextResponse.json({ success: false, error: 'Cannot transfer to same holder' }, { status: 400 });
    }

    // Check balance
    const holder = await prisma.holder.findUnique({
      where: { id: fromHolderId },
      include: { holderTransactions: true },
    });

    if (!holder) {
      return NextResponse.json({ success: false, error: 'Holder not found' }, { status: 400 });
    }

    const balance = holder.holderTransactions.reduce(
      (sum, tx) => sum + (tx.direction === 'IN' ? tx.amount : -tx.amount),
      0
    );

    if (balance < parseFloat(amount)) {
      return NextResponse.json({ success: false, error: 'Insufficient balance' }, { status: 400 });
    }

    const actorUserId = await resolveActorUserId(session.user);

    const transfer = await prisma.transfer.create({
      data: {
        fromHolderId,
        toHolderId,
        amount: parseFloat(amount),
        reason,
        transferDate: new Date(date),
        initiatedById: actorUserId,
        fromOtherEntityId: validFromEntity,
        toOtherEntityId: validToEntity,
      },
    });

    // Fire-and-forget: notify admins about transfer initiated
    getAdminUserIds(prisma)
      .then((ids) =>
        notifyUsers(prisma, ids, {
          title: 'Transfer Initiated',
          body: `৳${parseFloat(amount).toLocaleString()} from ${holder.holderName} to destination holder`,
          notificationType: 'TRANSFER_INITIATED',
          referenceType: 'transfer',
          referenceId: transfer.id,
        })
      )
      .catch((e) => console.error('Notify transfer error:', e));

    return NextResponse.json({ success: true, data: transfer });
  } catch (error) {
    console.error('Create transfer error:', error);
    return NextResponse.json({ success: false, error: 'Failed to create transfer' }, { status: 500 });
  }
}
