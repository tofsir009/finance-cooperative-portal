import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { parseDateRange } from '@/lib/reports';
import { renderToBuffer } from '@react-pdf/renderer';
import { ReportDocument } from '@/lib/pdf-report';
import fs from 'fs';
import path from 'path';
import React from 'react';

// Force Node.js runtime — @react-pdf/renderer is not compatible with Edge runtime
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const REPORT_TITLES: Record<string, string> = {
  'monthly-collection': 'Monthly Collection Report',
  'annual-summary': 'Annual Financial Summary',
  investment: 'Investment Report',
  expenses: 'Organizational Expense Report',
  'holder-history': 'Holder Balance History',
  'member-comparison': 'Member Financial Report',
  'extra-payments': 'Extra Payments Report',
};

async function getLogoBase64(): Promise<string | undefined> {
  try {
    const pngPath = path.join(process.cwd(), 'public', 'synerzy-logo.png');
    const pngBuffer = fs.readFileSync(pngPath);
    return pngBuffer.toString('base64');
  } catch {
    return undefined;
  }
}

async function fetchReportRows(
  reportType: string,
  from: string | null,
  to: string | null
): Promise<Record<string, unknown>[]> {
  const dateRange = parseDateRange(from, to);

  switch (reportType) {
    case 'monthly-collection': {
      const rows = await prisma.contribution.findMany({
        where: dateRange ? { paymentDate: dateRange } : {},
        include: {
          member: { select: { memberId: true, nameEnglish: true } },
          cycle: true,
        },
        orderBy: { paymentDate: 'desc' },
      });
      return rows.map((c) => ({
        memberId: c.member.memberId,
        memberName: c.member.nameEnglish,
        cycle: c.cycle.cycleName,
        amountDue: c.amountDue,
        amountPaid: c.amountPaid,
        status: c.status,
        paymentDate: c.paymentDate?.toISOString().split('T')[0] ?? '',
        isAdvance: c.isAdvance,
      }));
    }

    case 'annual-summary': {
      const year = Number(to ? new Date(to).getFullYear() : new Date().getFullYear());
      const start = new Date(year, 0, 1);
      const end = new Date(year + 1, 0, 1);
      const [contributions, extraPayments, expenses, investmentDistributions, loansIssued, repayments] =
        await Promise.all([
          prisma.contribution.aggregate({
            where: { paymentDate: { gte: start, lt: end } },
            _sum: { amountPaid: true },
          }),
          prisma.extraPayment.aggregate({
            where: { paymentDate: { gte: start, lt: end } },
            _sum: { amount: true },
          }),
          prisma.organizationalExpense.aggregate({
            where: { expenseDate: { gte: start, lt: end }, deletedAt: null },
            _sum: { amount: true },
          }),
          prisma.investmentProfitDistribution.aggregate({
            where: { distributedAt: { gte: start, lt: end } },
            _sum: { netProfit: true, synerzyNetToFund: true },
          }),
          prisma.loan.aggregate({
            where: { issuedDate: { gte: start, lt: end } },
            _sum: { amount: true },
          }),
          prisma.loanRepayment.aggregate({
            where: { repaymentDate: { gte: start, lt: end } },
            _sum: { amount: true },
          }),
        ]);
      return [
        {
          year,
          totalContributions: contributions._sum.amountPaid ?? 0,
          extraPayments: extraPayments._sum.amount ?? 0,
          totalExpenses: expenses._sum.amount ?? 0,
          investmentNetProfit: investmentDistributions._sum.netProfit ?? 0,
          synerzyNetToFund: investmentDistributions._sum.synerzyNetToFund ?? 0,
          loansIssued: loansIssued._sum.amount ?? 0,
          loanRepayments: repayments._sum.amount ?? 0,
        },
      ];
    }

    case 'expenses': {
      const rows = await prisma.organizationalExpense.findMany({
        where: dateRange ? { expenseDate: dateRange, deletedAt: null } : { deletedAt: null },
        orderBy: { expenseDate: 'desc' },
      });
      return rows.map((e) => ({
        date: e.expenseDate.toISOString().split('T')[0],
        category: e.category,
        description: e.description ?? '',
        amount: e.amount,
      }));
    }

    case 'extra-payments': {
      const rows = await prisma.extraPayment.findMany({
        where: dateRange ? { paymentDate: dateRange } : {},
        include: { member: { select: { memberId: true, nameEnglish: true } } },
        orderBy: { paymentDate: 'desc' },
      });
      return rows.map((ep) => ({
        memberId: ep.member?.memberId ?? '',
        memberName: ep.member?.nameEnglish ?? '',
        amount: ep.amount,
        purpose: ep.description ?? '',
        paymentDate: ep.paymentDate.toISOString().split('T')[0],
        notes: (ep as any).referenceNumber ?? '',
      }));
    }

    case 'holder-history': {
      const txs = await prisma.holderTransaction.findMany({
        where: dateRange ? { transactionDate: dateRange } : {},
        include: { holder: true },
        orderBy: { transactionDate: 'desc' },
      });
      return txs.map((tx) => ({
        holder: tx.holder.holderName,
        type: tx.transactionType,
        direction: tx.direction,
        amount: tx.direction === 'IN' ? tx.amount : -tx.amount,
        description: tx.description ?? '',
        date: tx.transactionDate.toISOString().split('T')[0],
      }));
    }

    case 'member-comparison': {
      const members = await prisma.user.findMany({
        where: { deletedAt: null },
        include: {
          contributions: true,
          loans: true,
        },
        orderBy: { memberId: 'asc' },
      });
      return members.map((m) => {
        const totalPaid = m.contributions.reduce((s, c) => s + c.amountPaid, 0);
        const totalDue = m.contributions.reduce((s, c) => s + c.amountDue, 0);
        const outstanding = totalDue - totalPaid;
        const loansTotal = m.loans.reduce((s, l) => s + l.amount, 0);
        return {
          memberId: m.memberId,
          name: m.nameEnglish,
          totalPaid,
          totalDue,
          outstanding,
          loansTotal,
          status: m.status,
        };
      });
    }

    case 'investment': {
      const investments = await prisma.investment.findMany({
        where: { deletedAt: null },
        include: {
          entries: { where: { deletedAt: null } },
          profitDistributions: true,
        },
        orderBy: { createdAt: 'desc' },
      });
      return investments.map((inv) => {
        const totalIncome = inv.entries
          .filter((e) => e.entryType === 'INCOME')
          .reduce((s, e) => s + e.amount, 0);
        const totalExpenses = inv.entries
          .filter((e) => e.entryType === 'EXPENSE')
          .reduce((s, e) => s + e.amount, 0);
        return {
          number: inv.investmentNumber,
          title: inv.title,
          category: inv.category,
          synerzyCapital: inv.synerzyCapital,
          totalAssetValue: inv.totalAssetValue,
          totalIncome,
          totalExpenses,
          netProfitLoss: totalIncome - totalExpenses,
          status: inv.status,
          startDate: inv.startDate.toISOString().split('T')[0],
        };
      });
    }

    default:
      return [];
  }
}

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 });
    }

    const { searchParams } = request.nextUrl;
    const reportType = searchParams.get('type') ?? 'monthly-collection';
    const from = searchParams.get('from');
    const to = searchParams.get('to');

    const reportTitle = REPORT_TITLES[reportType] ?? 'Financial Report';
    const dateRange =
      from && to
        ? `${from} to ${to}`
        : from
          ? `From ${from}`
          : to
            ? `Up to ${to}`
            : 'All time';
    const generatedAt = new Date().toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' });

    const [rows, logoBase64] = await Promise.all([
      fetchReportRows(reportType, from, to),
      getLogoBase64(),
    ]);

    const columns = rows.length > 0 ? Object.keys(rows[0]) : [];

    const doc = React.createElement(ReportDocument, {
      reportTitle,
      dateRange,
      generatedAt,
      columns,
      rows,
      logoBase64,
    }) as any;

    const buffer = await renderToBuffer(doc);

    const filename = `${reportType}-${from ?? 'all'}-to-${to ?? 'now'}.pdf`;

    return new NextResponse(buffer as unknown as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': String(buffer.byteLength),
      },
    });
  } catch (error) {
    console.error('PDF report error:', error);
    return NextResponse.json({ success: false, error: 'Failed to generate PDF' }, { status: 500 });
  }
}
