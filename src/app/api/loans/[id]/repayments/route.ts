import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { z } from 'zod';
import { resolveActorUserId } from '@/lib/actor';

const repaymentSchema = z.object({
  amount: z.number().positive(),
  repaymentDate: z.string().optional(),
  toHolderId: z.string().min(1),
  paymentMethod: z.enum(['CASH', 'BANK_TRANSFER', 'MOBILE_BANKING']).optional(),
  referenceNumber: z.string().optional(),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'SUPER_ADMIN')) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
    const actorUserId = await resolveActorUserId(session.user);

    const body = await request.json();
    const parsed = repaymentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const loan = await prisma.loan.findUnique({ where: { id } });
    if (!loan) {
      return NextResponse.json({ success: false, error: 'Loan not found' }, { status: 404 });
    }
    if (loan.status !== 'ACTIVE' && loan.status !== 'OVERDUE') {
      return NextResponse.json(
        { success: false, error: 'Repayments are only allowed for active/overdue loans' },
        { status: 400 }
      );
    }

    const remaining = Math.max(0, loan.amount - loan.amountRepaid);
    if (parsed.data.amount > remaining) {
      return NextResponse.json(
        { success: false, error: 'Repayment exceeds outstanding amount' },
        { status: 400 }
      );
    }

    const date = parsed.data.repaymentDate ? new Date(parsed.data.repaymentDate) : new Date();

    const result = await prisma.$transaction(async (tx) => {
      const repayment = await tx.loanRepayment.create({
        data: {
          loanId: id,
          amount: parsed.data.amount,
          repaymentDate: date,
          toHolderId: parsed.data.toHolderId,
          paymentMethod: parsed.data.paymentMethod,
          referenceNumber: parsed.data.referenceNumber,
          createdById: actorUserId,
        },
      });

      const holderTx = await tx.holderTransaction.create({
        data: {
          holderId: parsed.data.toHolderId,
          transactionType: 'LOAN_REPAYMENT_IN',
          direction: 'IN',
          amount: parsed.data.amount,
          description: `Loan repayment received`,
          referenceType: 'loan_repayment',
          referenceId: repayment.id,
          transactionDate: date,
          createdBy: actorUserId,
        },
      });

      await tx.loanRepayment.update({
        where: { id: repayment.id },
        data: { holderTransactionId: holderTx.id },
      });

      const updatedLoan = await tx.loan.update({
        where: { id },
        data: {
          amountRepaid: { increment: parsed.data.amount },
        },
      });

      const outstanding = Math.max(0, updatedLoan.amount - updatedLoan.amountRepaid);
      if (outstanding === 0) {
        await tx.loan.update({
          where: { id },
          data: { status: 'REPAID' },
        });
      } else if (new Date() > updatedLoan.dueDate) {
        await tx.loan.update({
          where: { id },
          data: { status: 'OVERDUE' },
        });
      }

      return repayment;
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    console.error('Create repayment error:', error);
    return NextResponse.json({ success: false, error: 'Failed to record repayment' }, { status: 500 });
  }
}
