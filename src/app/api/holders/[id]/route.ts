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
        const { holderName, holderCode } = body;

        if (!holderName || !holderCode) {
            return NextResponse.json({ success: false, error: 'Name and Code are required' }, { status: 400 });
        }

        const holder = await prisma.holder.findUnique({
            where: { id },
        });

        if (!holder) {
            return NextResponse.json({ success: false, error: 'Holder not found' }, { status: 404 });
        }

        const updated = await prisma.holder.update({
            where: { id },
            data: {
                holderName,
                holderCode,
            },
        });

        return NextResponse.json({ success: true, data: updated });
    } catch (error) {
        console.error('Update holder error:', error);
        return NextResponse.json({ success: false, error: 'Failed to update holder' }, { status: 500 });
    }
}
