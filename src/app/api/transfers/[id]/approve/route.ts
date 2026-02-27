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

    const transfer = await prisma.transfer.findUnique({
      where: { id },
    });

    if (!transfer) {
      return NextResponse.json({ success: false, error: 'Transfer not found' }, { status: 404 });
    }

    if (transfer.status !== 'PENDING') {
      return NextResponse.json({ success: false, error: 'Transfer already processed' }, { status: 400 });
    }

    // Admin cannot approve own transfer
    if (transfer.initiatedById === session.user.id && session.user.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ success: false, error: 'Cannot approve own transfer' }, { status: 400 });
    }

    const actorUserId = await resolveActorUserId(session.user);

    const updated = await prisma.$transaction(async (tx) => {
      const sourceHolder = await tx.holder.findUnique({
        where: { id: transfer.fromHolderId },
        include: { holderTransactions: true },
      });
      if (!sourceHolder) {
        throw new Error('Source holder not found');
      }

      const sourceBalance = sourceHolder.holderTransactions.reduce(
        (sum, transaction) => sum + (transaction.direction === 'IN' ? transaction.amount : -transaction.amount),
        0
      );
      if (sourceBalance < transfer.amount) {
        throw new Error('Insufficient balance');
      }

      const fromTx = await tx.holderTransaction.create({
        data: {
          holderId: transfer.fromHolderId,
          transactionType: 'TRANSFER_OUT',
          direction: 'OUT',
          amount: transfer.amount,
          description: `Transfer to holder`,
          referenceType: 'transfer',
          referenceId: transfer.id,
          transactionDate: transfer.transferDate,
          createdBy: actorUserId,
          otherEntityId: transfer.fromOtherEntityId ?? null,
        },
      });

      const toTx = await tx.holderTransaction.create({
        data: {
          holderId: transfer.toHolderId,
          transactionType: 'TRANSFER_IN',
          direction: 'IN',
          amount: transfer.amount,
          description: `Transfer from holder`,
          referenceType: 'transfer',
          referenceId: transfer.id,
          transactionDate: transfer.transferDate,
          createdBy: actorUserId,
          otherEntityId: transfer.toOtherEntityId ?? null,
        },
      });

      return tx.transfer.update({
        where: { id },
        data: {
          status: 'APPROVED',
          approvedById: actorUserId,
          fromTransactionId: fromTx.id,
          toTransactionId: toTx.id,
          actionedAt: new Date(),
        },
      });
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    console.error('Approve transfer error:', error);
    if (error instanceof Error && error.message === 'Insufficient balance') {
      return NextResponse.json({ success: false, error: 'Insufficient balance' }, { status: 400 });
    }
    return NextResponse.json({ success: false, error: 'Failed to approve transfer' }, { status: 500 });
  }
}
