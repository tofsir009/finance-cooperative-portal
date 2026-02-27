import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const { id } = await params;
        const session = await getServerSession(authOptions);
        if (!session) {
            return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
        }
        // Admins can check any member; regular members can only check their own eligibility
        const isMember = session.user.role === 'MEMBER' || session.user.role === 'FINANCE_ADMIN';
        if (isMember && session.user.id !== id) {
            return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
        }

        const member = await prisma.user.findUnique({
            where: { id },
            include: { contributions: true, loans: true },
        });
        if (!member) {
            return NextResponse.json({ success: false, error: 'Member not found' }, { status: 404 });
        }

        const membershipMonths =
            (new Date().getFullYear() - member.membershipStart.getFullYear()) * 12 +
            (new Date().getMonth() - member.membershipStart.getMonth());

        const activeLoan = member.loans.find(
            (loan) => loan.status === 'ACTIVE' || loan.status === 'OVERDUE'
        );
        const latestLoan = member.loans.sort(
            (a, b) => b.issuedDate.getTime() - a.issuedDate.getTime()
        )[0];

        const monthsSinceLastLoan = latestLoan
            ? (new Date().getFullYear() - latestLoan.issuedDate.getFullYear()) * 12 +
            (new Date().getMonth() - latestLoan.issuedDate.getMonth())
            : null;

        const totalContributed = member.contributions.reduce((sum, c) => sum + c.amountPaid, 0);
        const maxLoan = totalContributed * 0.8;

        const eligible =
            membershipMonths >= 24 &&
            !activeLoan &&
            (monthsSinceLastLoan === null || monthsSinceLastLoan >= 12);

        let reason = '';
        if (!eligible) {
            if (membershipMonths < 24) reason = `Member needs ${24 - membershipMonths} more month(s) (requires 24 months)`;
            else if (activeLoan) reason = 'Member already has an active or overdue loan';
            else if (monthsSinceLastLoan !== null && monthsSinceLastLoan < 12) reason = `Must wait ${12 - monthsSinceLastLoan} more month(s) after previous loan`;
        }

        return NextResponse.json({
            success: true,
            data: {
                eligible,
                reason: reason || undefined,
                maxLoan,
                membershipMonths,
                totalContributed,
                hasActiveLoan: Boolean(activeLoan),
                monthsSinceLastLoan,
            },
        });
    } catch (error) {
        console.error('Loan eligibility error:', error);
        return NextResponse.json(
            { success: false, error: 'Failed to calculate loan eligibility' },
            { status: 500 }
        );
    }
}
