import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { resolveAuditActorId } from '@/lib/actor';

const schema = z.object({
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 403 });
    }

    const body = await request.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const member = await prisma.user.findUnique({ where: { id } });
    if (!member || member.deletedAt) {
      return NextResponse.json({ success: false, error: 'Member not found' }, { status: 404 });
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 12);

    await prisma.user.update({
      where: { id },
      data: {
        passwordHash,
        // Clear any existing temp password
        tempPasswordHash: null,
        tempPasswordExpiresAt: null,
        // Force member to change password on next login
        mustResetPassword: true,
      },
    });

    const auditActorId = resolveAuditActorId(session.user);
    await prisma.auditLog.create({
      data: {
        actorType: 'super_admin',
        actorId: auditActorId,
        actorName: session.user.name || 'Super Admin',
        actorRole: 'SUPER_ADMIN',
        action: 'password_changed',
        entityType: 'user',
        entityId: id,
        entityDescription: member.nameEnglish,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Change password error:', error);
    return NextResponse.json({ success: false, error: 'Failed to change password' }, { status: 500 });
  }
}
