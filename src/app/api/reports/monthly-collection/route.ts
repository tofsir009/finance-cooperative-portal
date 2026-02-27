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
    const format = request.nextUrl.searchParams.get('format');

    const dateRange = parseDateRange(from, to);
    const contributions = await prisma.contribution.findMany({
      where: {
        ...(dateRange ? { paymentDate: dateRange } : {}),
      },
      include: {
        member: { select: { memberId: true, nameEnglish: true } },
        cycle: true,
      },
      orderBy: { paymentDate: 'desc' },
    });

    const rows = contributions.map((c) => ({
      memberId: c.member.memberId,
      memberName: c.member.nameEnglish,
      cycle: c.cycle.cycleName,
      amountDue: c.amountDue,
      amountPaid: c.amountPaid,
      status: c.status,
      paymentDate: c.paymentDate?.toISOString() ?? '',
      isAdvance: c.isAdvance,
    }));

    if (format === 'csv') {
      if (session.user.role !== 'ADMIN' && session.user.role !== 'SUPER_ADMIN') {
        return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
      }
      const csv = toCsv(rows);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="monthly-collection.csv"',
        },
      });
    }

    return NextResponse.json({ success: true, data: rows });
  } catch (error) {
    console.error('Monthly collection report error:', error);
    return NextResponse.json({ success: false, error: 'Failed to generate report' }, { status: 500 });
  }
}
