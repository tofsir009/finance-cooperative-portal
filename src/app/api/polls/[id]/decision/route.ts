import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { z } from 'zod';

const decisionSchema = z.object({
  managementDecision: z.string().min(1),
  managementReason: z.string().min(3),
});

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'SUPER_ADMIN')) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = decisionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const updated = await prisma.poll.update({
      where: { id },
      data: {
        status: 'MANAGEMENT_DECISION',
        managementDecision: parsed.data.managementDecision,
        managementReason: parsed.data.managementReason,
        decidedById: session.user.id,
        decidedAt: new Date(),
      },
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    console.error('Poll decision error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to apply management decision' },
      { status: 500 }
    );
  }
}
