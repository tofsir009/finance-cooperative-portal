import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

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

        const paymentReq = await prisma.paymentRequest.findUnique({
            where: { id },
        });

        if (!paymentReq) {
            return NextResponse.json({ success: false, error: 'Request not found' }, { status: 404 });
        }

        if (paymentReq.status !== 'PENDING') {
            return NextResponse.json({ success: false, error: 'Request already processed' }, { status: 400 });
        }

        await prisma.paymentRequest.update({
            where: { id },
            data: { status: 'REJECTED' },
        });

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Reject payment request error:', error);
        return NextResponse.json({ success: false, error: 'Failed to reject request' }, { status: 500 });
    }
}
