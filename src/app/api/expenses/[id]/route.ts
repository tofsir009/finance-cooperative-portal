import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ success: false, error: 'Unauthorized. Super Admin access required.' }, { status: 403 });
    }

    const { id } = await params;
    const body = await request.json();
    const { expenseName, description, amount, holderId, date } = body;

    const normalizedAmount = parseFloat(amount);
    if (isNaN(normalizedAmount) || normalizedAmount <= 0) {
      return NextResponse.json({ success: false, error: 'Invalid amount' }, { status: 400 });
    }

    const expenseDate = new Date(date);

    const expense = await prisma.organizationalExpense.findUnique({
      where: { id },
    });

    if (!expense) {
      return NextResponse.json({ success: false, error: 'Expense not found' }, { status: 404 });
    }

    // Since changing the amount or holder affects the balance, we need to completely revert the old transaction and make a new one.
    const updatedExpense = await prisma.$transaction(async (tx) => {
      // 1. Validate the old transaction exists
      if (expense.holderTransactionId) {
        const oldTx = await tx.holderTransaction.findUnique({
          where: { id: expense.holderTransactionId }
        });

        if (oldTx) {
          // If the holder stays the same, check balance delta. Wait, easiest is: reverse old, deduct new.
          // Is the old holder different from the new holder?
          // To reverse old completely, we actually don't NEED to make a reverse transaction because we can just update the old transaction in place
          // BUT if we change the holder, we update the holder_id of the transaction. Wait, if we change the holder_id or amount of transaction, we don't need to do any manual balance logic if balances are dynamically calculated. Wait! In this system, are Holder balances pre-calculated or dynamically calculated?
          // Let's check api/holders/route.ts or schema!
          // Looking at API, holder balances are calculated dynamically from `holderTransactions` or perhaps there is no `balance` field in `Holder`? 
          // From api/expenses/route.ts POST method:
          // it checks: `const balance = holder.holderTransactions.reduce(...)`
          // So balances are dynamically calculated! This means we just need to update the `HolderTransaction` row.

          await tx.holderTransaction.update({
            where: { id: expense.holderTransactionId },
            data: {
              amount: normalizedAmount,
              holderId: holderId,
              transactionDate: expenseDate,
              description: `Expense: ${expenseName}`,
            }
          });
        }
      }

      // 2. Update the expense record
      return await tx.organizationalExpense.update({
        where: { id },
        data: {
          expenseName,
          description,
          amount: normalizedAmount,
          holderId,
          expenseDate,
        }
      });
    });

    return NextResponse.json({ success: true, data: updatedExpense });
  } catch (error) {
    console.error('Update expense error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update expense' }, { status: 500 });
  }
}
