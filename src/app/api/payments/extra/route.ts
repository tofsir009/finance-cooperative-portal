import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { notifyUsers } from '@/lib/notifications';

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (
      !session ||
      (session.user.role !== 'ADMIN' &&
        session.user.role !== 'SUPER_ADMIN' &&
        session.user.role !== 'FINANCE_ADMIN')
    ) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { memberId, amount, holderId, date, description, reference, otherEntityId } = body;
    const parsedAmount = Number(amount);
    const validEntityId = (otherEntityId && otherEntityId !== "none" && otherEntityId.trim() !== "") ? otherEntityId : null;

    if (
      !Number.isFinite(parsedAmount) ||
      parsedAmount <= 0 ||
      !holderId ||
      !date ||
      !description ||
      description.length < 5
    ) {
      return NextResponse.json(
        { success: false, error: 'Missing required fields' },
        { status: 400 }
      );
    }

    const extraPayment = await prisma.$transaction(async (tx) => {
      const created = await tx.extraPayment.create({
        data: {
          memberId: memberId || null,
          amount: parsedAmount,
          holderId,
          paymentDate: new Date(date),
          description,
          referenceNumber: reference || null,
          createdBy: session.user.id,
        },
      });

      await tx.holderTransaction.create({
        data: {
          holderId,
          transactionType: 'EXTRA_PAYMENT_IN',
          direction: 'IN',
          amount: parsedAmount,
          description,
          otherEntityId: validEntityId,
          referenceType: 'extra_payment',
          referenceId: created.id,
          transactionDate: new Date(date),
          createdBy: session.user.id,
        },
      });

      if (validEntityId) {
        await (tx as any).otherEntity.update({
          where: { id: validEntityId },
          data: { balance: { increment: parsedAmount } },
        });
      }

      return created;
    });

    // Fire-and-forget: notify the member about payment received (if linked to a member)
    if (memberId) {
      notifyUsers(prisma, [memberId], {
        title: 'Payment Received',
        body: `৳${parsedAmount.toLocaleString()} extra payment processed`,
        notificationType: 'PAYMENT_RECEIVED',
        referenceType: 'payment',
        referenceId: extraPayment.id,
      }).catch((e) => console.error('Notify extra payment error:', e));
    }

    return NextResponse.json({ success: true, data: extraPayment });
  } catch (error) {
    console.error('Create extra payment error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to create extra payment' },
      { status: 500 }
    );
  }
}
