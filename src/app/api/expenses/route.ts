import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { resolveActorUserId } from '@/lib/actor';

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const q = request.nextUrl.searchParams.get('q')?.trim();
    const holderId = request.nextUrl.searchParams.get('holderId')?.trim();
    const from = request.nextUrl.searchParams.get('from');
    const to = request.nextUrl.searchParams.get('to');

    const where: any = {
      deletedAt: null,
    };
    if (q) {
      where.expenseName = { contains: q, mode: 'insensitive' };
    }
    if (holderId) {
      where.holderId = holderId;
    }
    if (from || to) {
      where.expenseDate = {};
      if (from) where.expenseDate.gte = new Date(from);
      if (to) where.expenseDate.lte = new Date(to);
    }

    const expenses = await prisma.organizationalExpense.findMany({
      where,
      orderBy: { expenseDate: 'desc' },
      include: {
        holder: true,
        createdByUser: true,
      },
    });

    return NextResponse.json({ success: true, data: expenses });
  } catch (error) {
    console.error('Get expenses error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch expenses' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'SUPER_ADMIN')) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { expenseName, description, amount, holderId, date, otherEntityId } = body;
    const validEntityId = (otherEntityId && otherEntityId !== "none" && otherEntityId.trim() !== "") ? otherEntityId : null;
    const actorUserId = await resolveActorUserId(session.user);

    const fullExpenseName = expenseName;

    const normalizedAmount = parseFloat(amount);
    const expenseDate = new Date(date);

    const expense = await prisma.$transaction(async (tx) => {
      const holder = await tx.holder.findUnique({
        where: { id: holderId },
        include: { holderTransactions: true },
      });
      if (!holder) {
        throw new Error('Holder not found');
      }

      const balance = holder.holderTransactions.reduce(
        (sum, transaction) => sum + (transaction.direction === 'IN' ? transaction.amount : -transaction.amount),
        0
      );
      if (balance < normalizedAmount) {
        throw new Error('Insufficient balance');
      }

      const createdExpense = await tx.organizationalExpense.create({
        data: {
          expenseName: fullExpenseName,
          description,
          amount: normalizedAmount,
          holderId,
          expenseDate,
          createdById: actorUserId,
        },
      });

      const holderTx = await tx.holderTransaction.create({
        data: {
          holderId,
          transactionType: 'EXPENSE_OUT',
          direction: 'OUT',
          amount: normalizedAmount,
          description: `Expense: ${fullExpenseName}`,
          referenceType: 'expense',
          otherEntityId: validEntityId,
          referenceId: createdExpense.id,
          transactionDate: expenseDate,
          createdBy: actorUserId,
        },
      });

      if (validEntityId) {
        await (tx as any).otherEntity.update({
          where: { id: validEntityId },
          data: { balance: { decrement: normalizedAmount } },
        });
      }

      return tx.organizationalExpense.update({
        where: { id: createdExpense.id },
        data: { holderTransactionId: holderTx.id },
      });
    });

    return NextResponse.json({ success: true, data: expense });
  } catch (error) {
    console.error('Create expense error:', error);
    if (error instanceof Error && error.message === 'Insufficient balance') {
      return NextResponse.json({ success: false, error: 'Insufficient balance' }, { status: 400 });
    }
    if (error instanceof Error && error.message === 'Holder not found') {
      return NextResponse.json({ success: false, error: 'Holder not found' }, { status: 404 });
    }
    return NextResponse.json({ success: false, error: 'Failed to create expense' }, { status: 500 });
  }
}
