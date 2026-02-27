import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { resolveActorUserId } from '@/lib/actor';

const updateEntrySchema = z.object({
  entryType: z.enum(['INCOME', 'EXPENSE']).optional(),
  amount: z.number().positive().optional(),
  description: z.string().min(1).optional(),
  entryDate: z.string().optional(),
});

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; eid: string }> }
) {
  try {
    const { id, eid } = await params;
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'SUPER_ADMIN')) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
    const actorUserId = await resolveActorUserId(session.user);

    const body = await request.json();
    const parsed = updateEntrySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const entryDate = parsed.data.entryDate ? new Date(parsed.data.entryDate) : undefined;
    const entryMonth = entryDate ? new Date(entryDate.getFullYear(), entryDate.getMonth(), 1) : undefined;

    const updated = await prisma.investmentEntry.updateMany({
      where: { id: eid, investmentId: id, deletedAt: null },
      data: {
        entryType: parsed.data.entryType,
        amount: parsed.data.amount,
        description: parsed.data.description,
        entryDate,
        entryMonth,
        updatedById: actorUserId,
      },
    });

    return NextResponse.json({ success: true, data: { updated: updated.count } });
  } catch (error) {
    console.error('Update investment entry error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update entry' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; eid: string }> }
) {
  try {
    const { id, eid } = await params;
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'SUPER_ADMIN')) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
    const actorUserId = await resolveActorUserId(session.user);

    const updated = await prisma.investmentEntry.updateMany({
      where: { id: eid, investmentId: id, deletedAt: null },
      data: {
        deletedAt: new Date(),
        updatedById: actorUserId,
      },
    });

    return NextResponse.json({ success: true, data: { deleted: updated.count } });
  } catch (error) {
    console.error('Delete investment entry error:', error);
    return NextResponse.json({ success: false, error: 'Failed to delete entry' }, { status: 500 });
  }
}
