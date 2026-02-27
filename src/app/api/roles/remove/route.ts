import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';

const removeSchema = z.object({
  memberId: z.string().min(1),
  reason: z.string().min(3),
});

export async function DELETE(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = removeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const member = await prisma.user.findUnique({ where: { id: parsed.data.memberId } });
    if (!member) {
      return NextResponse.json({ success: false, error: 'Member not found' }, { status: 404 });
    }

    if (member.role === 'MEMBER') {
      return NextResponse.json({ success: false, error: 'Member does not hold elevated role' }, { status: 400 });
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.roleHistory.updateMany({
        where: { memberId: member.id, removedAt: null },
        data: {
          removedAt: new Date(),
          removedBy: session.user.id,
          removalReason: parsed.data.reason,
        },
      });

      return tx.user.update({
        where: { id: member.id },
        data: { role: 'MEMBER' },
      });
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    console.error('Remove role error:', error);
    return NextResponse.json({ success: false, error: 'Failed to remove role' }, { status: 500 });
  }
}
