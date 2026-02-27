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
    const memberId = request.nextUrl.searchParams.get('memberId') ?? undefined;
    const format = request.nextUrl.searchParams.get('format');

    const dateRange = parseDateRange(from, to);
    const payments = await prisma.extraPayment.findMany({
      where: {
        ...(memberId ? { memberId } : {}),
        ...(dateRange ? { paymentDate: dateRange } : {}),
      },
      include: {
        member: { select: { memberId: true, nameEnglish: true } },
        holder: true,
      },
      orderBy: { paymentDate: 'desc' },
    });

    const rows = payments.map((payment) => ({
      date: payment.paymentDate.toISOString(),
      memberId: payment.member?.memberId ?? '',
      memberName: payment.member?.nameEnglish ?? 'General / Organization',
      amount: payment.amount,
      holder: payment.holder.holderName,
      description: payment.description,
      referenceNumber: payment.referenceNumber ?? '',
    }));

    if (format === 'csv') {
      if (session.user.role !== 'ADMIN' && session.user.role !== 'SUPER_ADMIN') {
        return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
      }
      return new NextResponse(toCsv(rows), {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="extra-payments-report.csv"',
        },
      });
    }

    return NextResponse.json({ success: true, data: rows });
  } catch (error) {
    console.error('Extra payments report error:', error);
    return NextResponse.json({ success: false, error: 'Failed to generate report' }, { status: 500 });
  }
}
