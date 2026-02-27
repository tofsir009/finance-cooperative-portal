import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { z } from 'zod';

const actionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('cancel'),
  }),
  z.object({
    action: z.literal('reject'),
    rejectionReason: z.string().min(1),
  }),
  z.object({
    action: z.literal('approve'),
    fromHolderId: z.string().min(1),
    issuedDate: z.string().optional(),
  }),
]);

// PATCH - Cancel (member), Approve/Reject (admin)
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const loanRequest = await prisma.loanRequest.findUnique({
      where: { id },
      include: {
        member: { include: { contributions: true, loans: true } },
      },
    });

    if (!loanRequest) {
      return NextResponse.json({ success: false, error: 'Loan request not found' }, { status: 404 });
    }

    if (loanRequest.status !== 'PENDING') {
      return NextResponse.json(
        { success: false, error: `Loan request is already ${loanRequest.status.toLowerCase()}` },
        { status: 400 }
      );
    }

    const body = await request.json();
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const { action } = parsed.data;

    // CANCEL — member cancels their own pending request
    if (action === 'cancel') {
      if (session.user.id !== loanRequest.memberId) {
        return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
      }
      const updated = await prisma.loanRequest.update({
        where: { id },
        data: { status: 'CANCELLED', reviewedAt: new Date(), reviewedById: session.user.id },
      });
      return NextResponse.json({ success: true, data: updated });
    }

    // REJECT or APPROVE — admins only
    const isAdmin = session.user.role === 'ADMIN' || session.user.role === 'SUPER_ADMIN';
    if (!isAdmin) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }

    if (action === 'reject') {
      const updated = await prisma.loanRequest.update({
        where: { id },
        data: {
          status: 'REJECTED',
          reviewedById: session.user.id,
          reviewedAt: new Date(),
          rejectionReason: parsed.data.rejectionReason,
        },
      });
      return NextResponse.json({ success: true, data: updated });
    }

    // APPROVE — issue the actual loan
    if (action === 'approve') {
      const { fromHolderId, issuedDate: issuedDateStr } = parsed.data;

      const member = loanRequest.member;

      // Re-validate eligibility at time of approval
      const membershipMonths =
        (new Date().getFullYear() - member.membershipStart.getFullYear()) * 12 +
        (new Date().getMonth() - member.membershipStart.getMonth());
      if (membershipMonths < 24) {
        return NextResponse.json(
          { success: false, error: 'Member no longer meets the 24-month membership requirement' },
          { status: 400 }
        );
      }

      const activeLoan = member.loans.find(
        (l) => l.status === 'ACTIVE' || l.status === 'OVERDUE'
      );
      if (activeLoan) {
        return NextResponse.json(
          { success: false, error: 'Member already has an active loan' },
          { status: 400 }
        );
      }

      const totalContributed = member.contributions.reduce((sum, c) => sum + c.amountPaid, 0);
      const maxLoan = totalContributed * 0.8;
      if (loanRequest.requestedAmount > maxLoan) {
        return NextResponse.json(
          { success: false, error: 'Requested amount now exceeds member eligibility limit' },
          { status: 400 }
        );
      }

      const holder = await prisma.holder.findUnique({
        where: { id: fromHolderId },
        include: { holderTransactions: true },
      });
      if (!holder) {
        return NextResponse.json({ success: false, error: 'Holder not found' }, { status: 404 });
      }

      const holderBalance = holder.holderTransactions.reduce(
        (sum, tx) => sum + (tx.direction === 'IN' ? tx.amount : -tx.amount),
        0
      );
      if (holderBalance < loanRequest.requestedAmount) {
        return NextResponse.json({ success: false, error: 'Insufficient holder balance' }, { status: 400 });
      }

      const issuedDate = issuedDateStr ? new Date(issuedDateStr) : new Date();
      const dueDate = new Date(issuedDate);
      dueDate.setMonth(dueDate.getMonth() + 3);

      const result = await prisma.$transaction(async (tx) => {
        // Create the loan
        const loan = await tx.loan.create({
          data: {
            memberId: loanRequest.memberId,
            amount: loanRequest.requestedAmount,
            fromHolderId,
            issuedDate,
            dueDate,
            approvedById: session.user.id,
          },
        });

        // Debit the holder
        const holderTx = await tx.holderTransaction.create({
          data: {
            holderId: fromHolderId,
            transactionType: 'LOAN_OUT',
            direction: 'OUT',
            amount: loanRequest.requestedAmount,
            description: `Loan issued to ${member.nameEnglish} (request approved)`,
            referenceType: 'loan',
            referenceId: loan.id,
            transactionDate: issuedDate,
            createdBy: session.user.id,
          },
        });

        // Link transaction to loan
        await tx.loan.update({
          where: { id: loan.id },
          data: { holderTransactionId: holderTx.id },
        });

        // Mark loan request as approved
        const updatedRequest = await tx.loanRequest.update({
          where: { id },
          data: {
            status: 'APPROVED',
            reviewedById: session.user.id,
            reviewedAt: new Date(),
            loanId: loan.id,
          },
        });

        return { loan, updatedRequest };
      });

      return NextResponse.json({ success: true, data: result });
    }

    return NextResponse.json({ success: false, error: 'Invalid action' }, { status: 400 });
  } catch (error) {
    console.error('Loan request action error:', error);
    return NextResponse.json({ success: false, error: 'Failed to process loan request' }, { status: 500 });
  }
}
