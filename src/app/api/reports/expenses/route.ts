import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { parseDateRange, toCsv } from '@/lib/reports';

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const from = request.nextUrl.searchParams.get('from');
    const to = request.nextUrl.searchParams.get('to');
    const holderId = request.nextUrl.searchParams.get('holderId') ?? undefined;
    const q = request.nextUrl.searchParams.get('q') ?? undefined;
    const format = request.nextUrl.searchParams.get('format');

    const dateRange = parseDateRange(from, to);
    const expenses = await prisma.organizationalExpense.findMany({
      where: {
        deletedAt: null,
        ...(dateRange ? { expenseDate: dateRange } : {}),
        ...(holderId ? { holderId } : {}),
        ...(q ? { expenseName: { contains: q } } : {}),
      },
      include: {
        holder: true,
        createdByUser: { select: { memberId: true, nameEnglish: true } },
      },
      orderBy: { expenseDate: 'desc' },
    });

    const rows = expenses.map((expense) => ({
      date: expense.expenseDate.toISOString(),
      expenseName: expense.expenseName,
      holder: expense.holder.holderName,
      amount: expense.amount,
      createdBy: expense.createdByUser.nameEnglish,
      description: expense.description ?? '',
    }));

    if (format === 'csv') {
      if (session.user.role !== 'ADMIN' && session.user.role !== 'SUPER_ADMIN') {
        return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
      }
      return new NextResponse(toCsv(rows), {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="expenses-report.csv"',
        },
      });
    }

    return NextResponse.json({ success: true, data: rows });
  } catch (error) {
    console.error('Expenses report error:', error);
    return NextResponse.json({ success: false, error: 'Failed to generate report' }, { status: 500 });
  }
}
