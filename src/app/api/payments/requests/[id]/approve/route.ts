import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { resolveActorUserId } from '@/lib/actor';

export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const session = await getServerSession(authOptions);
        if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'SUPER_ADMIN' && session.user.role !== 'FINANCE_ADMIN')) {
            return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
        }

        const { id } = await params;
        const actorUserId = await resolveActorUserId(session.user);

        const paymentReq = await prisma.paymentRequest.findUnique({
            where: { id },
        });

        if (!paymentReq) {
            return NextResponse.json({ success: false, error: 'Request not found' }, { status: 404 });
        }

        if (paymentReq.status !== 'PENDING') {
            return NextResponse.json({ success: false, error: 'Request already processed' }, { status: 400 });
        }

        if (paymentReq.requestType === 'EXTRA') {
            const res = await fetch(new URL('/api/payments/extra', request.url), {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Cookie': request.headers.get('cookie') || '',
                },
                body: JSON.stringify({
                    memberId: paymentReq.memberId,
                    amount: paymentReq.amount.toString(),
                    holderId: paymentReq.holderId,
                    date: paymentReq.paymentDate.toISOString(),
                    description: paymentReq.description,
                    reference: paymentReq.referenceNumber,
                }),
            });

            const data = await res.json();
            if (!data.success) {
                return NextResponse.json({ success: false, error: data.error }, { status: 400 });
            }
        } else {
            const res = await fetch(new URL('/api/payments/contributions', request.url), {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Cookie': request.headers.get('cookie') || '',
                },
                body: JSON.stringify({
                    payments: [{
                        memberId: paymentReq.memberId,
                        amount: paymentReq.amount.toString(),
                        holderId: paymentReq.holderId,
                        date: paymentReq.paymentDate.toISOString(),
                        reference: paymentReq.referenceNumber,
                    }]
                }),
            });

            const data = await res.json();
            if (!data.success) {
                return NextResponse.json({ success: false, error: data.error }, { status: 400 });
            }
        }

        await prisma.paymentRequest.update({
            where: { id },
            data: { status: 'APPROVED' },
        });

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Approve payment request error:', error);
        return NextResponse.json({ success: false, error: 'Failed to approve request' }, { status: 500 });
    }
}
