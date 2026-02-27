import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { z } from 'zod';

const createLoanRequestSchema = z.object({
  requestedAmount: z.number().positive(),
  purpose: z.string().min(1).max(500),
});

// GET - List loan requests
// - Members see only their own requests
// - Admins/Finance Admins see all requests
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const isAdmin =
      session.user.role === 'ADMIN' ||
      session.user.role === 'SUPER_ADMIN' ||
      session.user.role === 'FINANCE_ADMIN';

    const where = isAdmin ? {} : { memberId: session.user.id };

    const requests = await prisma.loanRequest.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        member: {
          select: { id: true, memberId: true, nameEnglish: true, nameBangla: true, mobile: true },
        },
      },
    });

    return NextResponse.json({ success: true, data: requests });
  } catch (error) {
    console.error('Get loan requests error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch loan requests' }, { status: 500 });
  }
}

// POST - Member submits a loan request
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    // Only members (not admins) submit loan requests through this endpoint
    // Admins issue loans directly via POST /api/loans
    if (session.user.role !== 'MEMBER') {
      return NextResponse.json(
        { success: false, error: 'Admins should use the direct loan issuance endpoint' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = createLoanRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    // Check eligibility before submitting
    const member = await prisma.user.findUnique({
      where: { id: session.user.id },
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
        {
          success: false,
          error: `Not eligible: need ${24 - membershipMonths} more month(s) of membership (requires 24 months)`,
        },
        { status: 400 }
      );
    }

    const activeLoan = member.loans.find(
      (loan) => loan.status === 'ACTIVE' || loan.status === 'OVERDUE'
    );
    if (activeLoan) {
      return NextResponse.json(
        { success: false, error: 'Not eligible: you already have an active or overdue loan' },
        { status: 400 }
      );
    }

    const latestLoan = [...member.loans].sort(
      (a, b) => b.issuedDate.getTime() - a.issuedDate.getTime()
    )[0];
    if (latestLoan) {
      const monthsSinceLastLoan =
        (new Date().getFullYear() - latestLoan.issuedDate.getFullYear()) * 12 +
        (new Date().getMonth() - latestLoan.issuedDate.getMonth());
      if (monthsSinceLastLoan < 12) {
        return NextResponse.json(
          {
            success: false,
            error: `Not eligible: must wait ${12 - monthsSinceLastLoan} more month(s) after your previous loan`,
          },
          { status: 400 }
        );
      }
    }

    const totalContributed = member.contributions.reduce((sum, c) => sum + c.amountPaid, 0);
    const maxLoan = totalContributed * 0.8;
    if (parsed.data.requestedAmount > maxLoan) {
      return NextResponse.json(
        {
          success: false,
          error: `Requested amount exceeds your maximum eligible loan of ৳${maxLoan.toLocaleString('en-IN')}`,
        },
        { status: 400 }
      );
    }

    // Check for existing pending request
    const existingPending = await prisma.loanRequest.findFirst({
      where: { memberId: session.user.id, status: 'PENDING' },
    });
    if (existingPending) {
      return NextResponse.json(
        { success: false, error: 'You already have a pending loan request' },
        { status: 400 }
      );
    }

    const loanRequest = await prisma.loanRequest.create({
      data: {
        memberId: session.user.id,
        requestedAmount: parsed.data.requestedAmount,
        purpose: parsed.data.purpose,
        status: 'PENDING',
      },
      include: {
        member: {
          select: { id: true, memberId: true, nameEnglish: true },
        },
      },
    });

    return NextResponse.json({ success: true, data: loanRequest });
  } catch (error) {
    console.error('Create loan request error:', error);
    return NextResponse.json({ success: false, error: 'Failed to submit loan request' }, { status: 500 });
  }
}
