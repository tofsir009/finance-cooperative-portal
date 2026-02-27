import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { resolveActorUserId } from '@/lib/actor';

export async function GET(request: NextRequest) {
    try {
        const session = await getServerSession(authOptions);
        if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'SUPER_ADMIN' && session.user.role !== 'FINANCE_ADMIN')) {
            return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
        }

        const requests = await prisma.paymentRequest.findMany({
            where: { status: 'PENDING' },
            orderBy: { createdAt: 'desc' },
            include: {
                member: true,
                holder: true,
            }
        });

        return NextResponse.json({ success: true, data: requests });
    } catch (error) {
        console.error('Get payment requests error:', error);
        return NextResponse.json({ success: false, error: 'Failed to fetch payment requests' }, { status: 500 });
    }
}

export async function POST(request: NextRequest) {
    try {
        const session = await getServerSession(authOptions);
        if (!session) {
            return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
        }

        // Must be member making their own request or an org extra payment
        const body = await request.json();
        const { memberId, amount, holderId, date, description, reference } = body;

        const isExtra = !memberId;
        const actorUserId = await resolveActorUserId(session.user);

        if (!isExtra && memberId !== session.user.id && session.user.role === 'MEMBER') {
            return NextResponse.json({ success: false, error: 'Cannot request for another member' }, { status: 403 });
        }

        const normalizedAmount = parseFloat(amount);
        if (isNaN(normalizedAmount) || normalizedAmount <= 0) {
            return NextResponse.json({ success: false, error: 'Invalid amount' }, { status: 400 });
        }

        const pr = await prisma.paymentRequest.create({
            data: {
                memberId: memberId || actorUserId, // If it's general org extra payment, attach the actor who requested it? Actually schema requires memberId. So for extra payment, we link the submitting member.
                amount: normalizedAmount,
                holderId,
                paymentDate: new Date(date),
                referenceNumber: reference || null,
                requestType: isExtra ? 'EXTRA' : 'CONTRIBUTION',
                description: description || null,
                status: 'PENDING',
            }
        });

        return NextResponse.json({ success: true, data: pr });
    } catch (error) {
        console.error('Create payment request error:', error);
        return NextResponse.json({ success: false, error: 'Failed to create payment request' }, { status: 500 });
    }
}
