import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';

const assignSchema = z.object({
  memberId: z.string().min(1),
  role: z.enum(['ADMIN', 'FINANCE_ADMIN']),
  reason: z.string().min(3),
});

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = assignSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const member = await prisma.user.findUnique({ where: { id: parsed.data.memberId } });
    if (!member || member.deletedAt) {
      return NextResponse.json({ success: false, error: 'Member not found' }, { status: 404 });
    }

    if (parsed.data.role === 'ADMIN') {
      const count = await prisma.user.count({
        where: { role: 'ADMIN', deletedAt: null },
      });
      if (count >= 2) {
        return NextResponse.json({ success: false, error: 'Maximum 2 Admins allowed' }, { status: 400 });
      }
    }

    if (parsed.data.role === 'FINANCE_ADMIN') {
      const count = await prisma.user.count({
        where: { role: 'FINANCE_ADMIN', deletedAt: null },
      });
      if (count >= 1) {
        return NextResponse.json({ success: false, error: 'Maximum 1 Finance Admin allowed' }, { status: 400 });
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      if (member.role !== 'MEMBER') {
        await tx.roleHistory.updateMany({
          where: { memberId: member.id, removedAt: null },
          data: {
          removedAt: new Date(),
          removedBy: session.user.id,
          removalReason: parsed.data.reason,
        },
      });
      }

      const updated = await tx.user.update({
        where: { id: member.id },
        data: { role: parsed.data.role },
      });

      await tx.roleHistory.create({
        data: {
          memberId: member.id,
          role: parsed.data.role,
          assignedBy: session.user.id,
          assignedReason: parsed.data.reason,
        },
      });

      return updated;
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    console.error('Assign role error:', error);
    return NextResponse.json({ success: false, error: 'Failed to assign role' }, { status: 500 });
  }
}
