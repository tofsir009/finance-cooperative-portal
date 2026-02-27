import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { resolveActorUserId, resolveAuditActorId } from '@/lib/actor';

// GET /api/investments/[id]/entries
export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const { id } = await params;
        const session = await getServerSession(authOptions);
        if (!session) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });

        const entries = await prisma.investmentEntry.findMany({
            where: { investmentId: id, deletedAt: null },
            orderBy: { entryDate: 'desc' },
        });

        return NextResponse.json({ success: true, data: entries });
    } catch (error) {
        return NextResponse.json({ success: false, error: 'Failed to fetch entries' }, { status: 500 });
    }
}

// POST /api/investments/[id]/entries
export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const { id } = await params;
        const session = await getServerSession(authOptions);
        if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'SUPER_ADMIN')) {
            return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
        }
        const actorUserId = await resolveActorUserId(session.user);
        const auditActorId = resolveAuditActorId(session.user);

        const { entryType, amount, description, entryDate } = await request.json();

        if (!entryType || !amount || !description || !entryDate) {
            return NextResponse.json({ success: false, error: 'All fields required' }, { status: 400 });
        }

        const date = new Date(entryDate);
        const entryMonth = new Date(date.getFullYear(), date.getMonth(), 1);

        const entry = await prisma.investmentEntry.create({
            data: {
                investmentId: id,
                entryType,
                amount: parseFloat(amount),
                description,
                entryDate: date,
                entryMonth,
                createdById: actorUserId,
            },
        });

        await prisma.auditLog.create({
            data: {
                actorType: 'user',
                actorId: auditActorId,
                actorName: session.user.name || '',
                actorRole: session.user.role,
                action: 'investment_entry_created',
                entityType: 'investment_entry',
                entityId: entry.id,
                entityDescription: `${entryType} ৳${amount} — ${description}`,
                afterValue: JSON.stringify(entry),
            },
        });

        return NextResponse.json({ success: true, data: entry });
    } catch (error) {
        console.error('Investment entry error:', error);
        return NextResponse.json({ success: false, error: 'Failed to create entry' }, { status: 500 });
    }
}
