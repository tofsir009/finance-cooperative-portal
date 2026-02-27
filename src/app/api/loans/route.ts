import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { z } from 'zod';

const createLoanSchema = z.object({
  memberId: z.string().min(1),
  amount: z.number().positive(),
  fromHolderId: z.string().min(1),
  issuedDate: z.string().optional(),
});

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    await prisma.loan.updateMany({
      where: {
        status: 'ACTIVE',
        dueDate: { lt: new Date() },
      },
      data: { status: 'OVERDUE' },
    });

    const loans = await prisma.loan.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        member: true,
        fromHolder: true,
      },
    });

    return NextResponse.json({ success: true, data: loans });
  } catch (error) {
    console.error('Get loans error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch loans' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'SUPER_ADMIN')) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = createLoanSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const member = await prisma.user.findUnique({
      where: { id: parsed.data.memberId },
      include: { contributions: true, loans: true },
    });
    if (!member) {
      return NextResponse.json({ success: false, error: 'Member not found' }, { status: 404 });
    }

    const membershipMonths =
      (new Date().getFullYear() - member.membershipStart.getFullYear()) * 12 +
      (new Date().getMonth() - member.membershipStart.getMonth());
    if (membershipMonths < 24) {
      return NextResponse.json(
        { success: false, error: 'Member must complete 24 months before loan eligibility' },
        { status: 400 }
      );
    }

    const activeLoan = member.loans.find(
      (loan) => loan.status === 'ACTIVE' || loan.status === 'OVERDUE'
    );
    if (activeLoan) {
      return NextResponse.json({ success: false, error: 'Member already has an active loan' }, { status: 400 });
    }

    const latestLoan = member.loans.sort(
      (a, b) => b.issuedDate.getTime() - a.issuedDate.getTime()
    )[0];
    if (latestLoan) {
      const monthsSinceLastLoan =
        (new Date().getFullYear() - latestLoan.issuedDate.getFullYear()) * 12 +
        (new Date().getMonth() - latestLoan.issuedDate.getMonth());
      if (monthsSinceLastLoan < 12) {
        return NextResponse.json(
          { success: false, error: 'New loan requires a 12 month wait after previous loan' },
          { status: 400 }
        );
      }
    }

    const totalContributed = member.contributions.reduce((sum, c) => sum + c.amountPaid, 0);
    const maxLoan = totalContributed * 0.8;
    if (parsed.data.amount > maxLoan) {
      return NextResponse.json(
        { success: false, error: `Loan exceeds eligibility limit (${maxLoan.toFixed(2)})` },
        { status: 400 }
      );
    }

    const holder = await prisma.holder.findUnique({
      where: { id: parsed.data.fromHolderId },
      include: { holderTransactions: true },
    });
    if (!holder) {
      return NextResponse.json({ success: false, error: 'Holder not found' }, { status: 404 });
    }

    const holderBalance = holder.holderTransactions.reduce(
      (sum, tx) => sum + (tx.direction === 'IN' ? tx.amount : -tx.amount),
      0
    );
    if (holderBalance < parsed.data.amount) {
      return NextResponse.json({ success: false, error: 'Insufficient holder balance' }, { status: 400 });
    }

    const issuedDate = parsed.data.issuedDate ? new Date(parsed.data.issuedDate) : new Date();
    const dueDate = new Date(issuedDate);
    dueDate.setMonth(dueDate.getMonth() + 3);

    const created = await prisma.$transaction(async (tx) => {
      const loan = await tx.loan.create({
        data: {
          memberId: parsed.data.memberId,
          amount: parsed.data.amount,
          fromHolderId: parsed.data.fromHolderId,
          issuedDate,
          dueDate,
          approvedById: session.user.id,
        },
      });

      const holderTx = await tx.holderTransaction.create({
        data: {
          holderId: parsed.data.fromHolderId,
          transactionType: 'LOAN_OUT',
          direction: 'OUT',
          amount: parsed.data.amount,
          description: `Loan issued to ${member.nameEnglish}`,
          referenceType: 'loan',
          referenceId: loan.id,
          transactionDate: issuedDate,
          createdBy: session.user.id,
        },
      });

      return tx.loan.update({
        where: { id: loan.id },
        data: { holderTransactionId: holderTx.id },
      });
    });

    return NextResponse.json({ success: true, data: created });
  } catch (error) {
    console.error('Create loan error:', error);
    return NextResponse.json({ success: false, error: 'Failed to create loan' }, { status: 500 });
  }
}
