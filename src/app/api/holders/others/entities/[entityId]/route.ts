import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { z } from 'zod';

const updateEntitySchema = z.object({
    name: z.string().min(2),
});

export async function PUT(
    request: NextRequest,
    { params }: { params: Promise<{ entityId: string }> }
) {
    try {
        const { entityId } = await params;
        const session = await getServerSession(authOptions as any);
        if (!session || ((session as any).user.role !== 'SUPER_ADMIN' && (session as any).user.role !== 'ADMIN')) {
            return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
        }

        const body = await request.json();
        const parsed = updateEntitySchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json(
                { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
                { status: 400 }
            );
        }

        const existingEntity = await (prisma as any).otherEntity.findUnique({
            where: { id: entityId },
        });

        if (!existingEntity) {
            return NextResponse.json({ success: false, error: 'Entity not found' }, { status: 404 });
        }

        const updated = await (prisma as any).otherEntity.update({
            where: { id: entityId },
            data: { name: parsed.data.name },
        });

        return NextResponse.json({ success: true, data: updated });
    } catch (error) {
        console.error('Update entity error:', error);
        return NextResponse.json({ success: false, error: 'Failed to update entity' }, { status: 500 });
    }
}

export async function DELETE(
    request: NextRequest,
    { params }: { params: Promise<{ entityId: string }> }
) {
    try {
        const { entityId } = await params;
        const session = await getServerSession(authOptions as any);
        if (!session || (session as any).user.role !== 'SUPER_ADMIN') {
            // Only Super Admin should delete entities entirely.
            return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
        }

        const existingEntity = await (prisma as any).otherEntity.findUnique({
            where: { id: entityId },
            include: {
                _count: {
                    select: { transactions: true },
                },
            }
        });

        if (!existingEntity) {
            return NextResponse.json({ success: false, error: 'Entity not found' }, { status: 404 });
        }

        if (existingEntity.balance !== 0) {
            return NextResponse.json(
                { success: false, error: 'Cannot delete an entity with a non-zero balance. Please transfer the funds out first.' },
                { status: 400 }
            );
        }

        await (prisma as any).otherEntity.delete({
            where: { id: entityId },
        });

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error('Delete entity error:', error);
        return NextResponse.json({ success: false, error: 'Failed to delete entity' }, { status: 500 });
    }
}
