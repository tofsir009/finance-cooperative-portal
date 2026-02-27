import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';

const transferSchema = z.object({
  fromMemberId: z.string().min(1),
  toMemberId: z.string().min(1),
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
    const parsed = transferSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }
    if (parsed.data.fromMemberId === parsed.data.toMemberId) {
      return NextResponse.json({ success: false, error: 'Source and target cannot be same' }, { status: 400 });
    }

    const [fromMember, toMember] = await Promise.all([
      prisma.user.findUnique({ where: { id: parsed.data.fromMemberId } }),
      prisma.user.findUnique({ where: { id: parsed.data.toMemberId } }),
    ]);
    if (!fromMember || !toMember) {
      return NextResponse.json({ success: false, error: 'Member not found' }, { status: 404 });
    }
    if (fromMember.role !== parsed.data.role) {
      return NextResponse.json({ success: false, error: `Source member does not hold role ${parsed.data.role}` }, { status: 400 });
    }

    const result = await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: fromMember.id },
        data: { role: 'MEMBER' },
      });
      await tx.user.update({
        where: { id: toMember.id },
        data: { role: parsed.data.role },
      });

      await tx.roleHistory.updateMany({
        where: { memberId: fromMember.id, removedAt: null },
        data: {
          removedAt: new Date(),
          removedBy: session.user.id,
          removalReason: parsed.data.reason,
        },
      });
      await tx.roleHistory.create({
        data: {
          memberId: toMember.id,
          role: parsed.data.role,
          assignedBy: session.user.id,
          assignedReason: parsed.data.reason,
        },
      });

      return {
        from: { id: fromMember.id, role: 'MEMBER' },
        to: { id: toMember.id, role: parsed.data.role },
      };
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    console.error('Transfer role error:', error);
    return NextResponse.json({ success: false, error: 'Failed to transfer role' }, { status: 500 });
  }
}
