import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { notifyUsers } from '@/lib/notifications';
import { ContributionStatus, Prisma } from '@prisma/client';

// Auto-assignment logic for contributions
async function assignPayment(
  tx: Prisma.TransactionClient,
  memberId: string,
  amountPaid: number,
  holderId: string,
  paymentDate: Date,
  referenceNumber: string | null,
  createdById: string,
  otherEntityId?: string
) {
  const member = await tx.user.findUnique({
    where: { id: memberId },
    include: {
      contributions: {
        include: { cycle: true },
        orderBy: { cycle: { cycleMonth: 'desc' } },
      },
    },
  });

  if (!member) throw new Error('Member not found');

  const sharesCount = member.sharesCount;
  const firstMonthAmount = 3000 * sharesCount;
  const regularAmount = 2000 * sharesCount;
  const foundingMonth = new Date('2025-02-01');

  // Find last fully paid month
  const fullyPaidContributions = member.contributions.filter(
    (c) => c.status === 'PAID' || c.status === 'LATE' || c.status === 'ADVANCE'
  );

  let lastPaidMonth: Date | null = null;
  if (fullyPaidContributions.length > 0) {
    lastPaidMonth = fullyPaidContributions.sort(
      (a, b) => b.cycle.cycleMonth.getTime() - a.cycle.cycleMonth.getTime()
    )[0].cycle.cycleMonth;
  }

  // Determine start month for assignment
  let nextMonth: Date;
  if (!lastPaidMonth) {
    nextMonth = foundingMonth;
  } else {
    nextMonth = new Date(lastPaidMonth);
    nextMonth.setMonth(nextMonth.getMonth() + 1);
  }

  // Get or create payment session
  const paymentSession = await tx.paymentSession.create({
    data: {
      memberId,
      totalAmount: amountPaid,
      holderId,
      paymentDate,
      referenceNumber,
      monthsCovered: 0,
      createdBy: createdById,
    },
  });

  let remaining = amountPaid;
  const assignments: any[] = [];

  while (remaining > 0) {
    // Get or create cycle for this month
    let cycle = await tx.contributionCycle.findUnique({
      where: { cycleMonth: nextMonth },
    });

    if (!cycle) {
      const isFirstMonth = nextMonth.getTime() === foundingMonth.getTime();
      cycle = await tx.contributionCycle.create({
        data: {
          cycleName: `${nextMonth.toLocaleString('en-US', { month: 'long' })} ${nextMonth.getFullYear()}`,
          cycleMonth: nextMonth,
          dueDate: new Date(nextMonth.getFullYear(), nextMonth.getMonth(), 15),
          amountPerShare: isFirstMonth ? 3000 : 2000,
        },
      });
    }

    const isFirstMonth = nextMonth.getTime() === foundingMonth.getTime();
    const due = isFirstMonth ? firstMonthAmount : regularAmount;

    // Check if contribution already exists
    let contribution = await tx.contribution.findUnique({
      where: {
        memberId_cycleId: { memberId, cycleId: cycle.id },
      },
    });

    if (!contribution) {
      contribution = await tx.contribution.create({
        data: {
          memberId,
          cycleId: cycle.id,
          amountDue: due,
          amountPaid: 0,
          status: 'UNPAID',
          createdBy: createdById,
        },
      });
    }

    const alreadyPaid = contribution.amountPaid;
    const stillDue = contribution.amountDue - alreadyPaid;
    const paying = Math.min(remaining, stillDue);
    const newPaidAmount = alreadyPaid + paying;

    // Determine status
    let status: ContributionStatus;
    if (newPaidAmount >= contribution.amountDue) {
      const now = new Date();
      const isAdvance = nextMonth > new Date(now.getFullYear(), now.getMonth(), 1);
      const isLate = paymentDate > cycle.dueDate;
      status = isAdvance ? 'ADVANCE' : (isLate ? 'LATE' : 'PAID');
    } else {
      status = 'PARTIAL';
    }

    // Update contribution
    await tx.contribution.update({
      where: { id: contribution.id },
      data: {
        amountPaid: newPaidAmount,
        paymentDate,
        holderId,
        status,
        paymentSessionId: paymentSession.id,
        updatedBy: createdById,
      },
    });

    assignments.push({
      month: cycle.cycleName,
      amount: paying,
      status,
    });

    remaining -= paying;
    nextMonth = new Date(nextMonth);
    nextMonth.setMonth(nextMonth.getMonth() + 1);
  }

  // Update payment session with months covered
  await tx.paymentSession.update({
    where: { id: paymentSession.id },
    data: { monthsCovered: assignments.length },
  });

  // Create holder transaction
  await tx.holderTransaction.create({
    data: {
      holderId,
      transactionType: 'CONTRIBUTION_IN',
      direction: 'IN',
      amount: amountPaid,
      description: `Contribution from ${member.nameEnglish}`,
      referenceType: 'payment_session',
      otherEntityId,
      referenceId: paymentSession.id,
      transactionDate: paymentDate,
      createdBy: createdById,
    },
  });

  if (otherEntityId) {
    await (tx as any).otherEntity.update({
      where: { id: otherEntityId },
      data: { balance: { increment: amountPaid } },
    });
  }

  return {
    memberName: member.nameEnglish,
    totalAmount: amountPaid,
    months: assignments,
    holder: (await tx.holder.findUnique({ where: { id: holderId } }))?.holderName,
    date: paymentDate.toLocaleDateString(),
  };
}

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
    const { payments } = body;

    if (!payments || !Array.isArray(payments) || payments.length === 0) {
      return NextResponse.json({ success: false, error: 'No payments provided' }, { status: 400 });
    }

    const results = await prisma.$transaction(async (tx) => {
      const output: any[] = [];

      for (const payment of payments) {
        const { memberId, amount, holderId, date, reference, otherEntityId } = payment;
        const validEntityId = (otherEntityId && otherEntityId !== "none" && otherEntityId.trim() !== "") ? otherEntityId : null;
        const amountNumber = Number(amount);
        if (!memberId || !holderId || !Number.isFinite(amountNumber) || amountNumber <= 0) {
          continue;
        }

        const result = await assignPayment(
          tx,
          memberId,
          amountNumber,
          holderId,
          new Date(date),
          reference || null,
          session.user.id,
          validEntityId
        );
        output.push(result);
      }

      return output;
    });

    // Fire-and-forget: notify each member about contribution payment processed
    const memberIds = [...new Set(payments.map((p: any) => p.memberId).filter(Boolean))];
    if (memberIds.length > 0) {
      notifyUsers(prisma, memberIds, {
        title: 'Payment Received',
        body: '৳contribution payment processed',
        notificationType: 'PAYMENT_RECEIVED',
        referenceType: 'payment',
        referenceId: undefined,
      }).catch((e) => console.error('Notify contribution error:', e));
    }

    return NextResponse.json({ success: true, data: results });
  } catch (error) {
    console.error('Process payments error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to process payments' },
      { status: 500 }
    );
  }
}
