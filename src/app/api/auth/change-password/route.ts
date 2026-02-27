import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import bcrypt from 'bcrypt';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';

const authenticatedSchema = z.object({
  currentPassword: z.string().min(1).optional(),
  newPassword: z.string().min(8),
});

const tempSchema = z.object({
  email: z.string().email(),
  tempPassword: z.string().min(1),
  newPassword: z.string().min(8),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const session = await getServerSession(authOptions);

    if (session?.user) {
      const parsed = authenticatedSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
          { status: 400 }
        );
      }

      if (session.user.role === 'SUPER_ADMIN') {
        if (!parsed.data.currentPassword) {
          return NextResponse.json({ success: false, error: 'Current password is required' }, { status: 400 });
        }

        const superAdmin = await prisma.superAdmin.findUnique({ where: { id: session.user.id } });
        if (!superAdmin) {
          return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 });
        }

        const currentMatches = await bcrypt.compare(
          parsed.data.currentPassword,
          superAdmin.passwordHash
        );
        if (!currentMatches) {
          return NextResponse.json({ success: false, error: 'Current password is incorrect' }, { status: 400 });
        }

        const newHash = await bcrypt.hash(parsed.data.newPassword, 12);
        await prisma.superAdmin.update({
          where: { id: superAdmin.id },
          data: { passwordHash: newHash },
        });
        return NextResponse.json({ success: true, data: { changed: true } });
      }

      const user = await prisma.user.findUnique({ where: { id: session.user.id } });
      if (!user) {
        return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 });
      }

      if (user.mustResetPassword && !parsed.data.currentPassword) {
        const newHash = await bcrypt.hash(parsed.data.newPassword, 12);
        await prisma.user.update({
          where: { id: user.id },
          data: {
            passwordHash: newHash,
            tempPasswordHash: null,
            tempPasswordExpiresAt: null,
            mustResetPassword: false,
          },
        });
        return NextResponse.json({ success: true, data: { changed: true } });
      }

      if (!parsed.data.currentPassword) {
        return NextResponse.json({ success: false, error: 'Current password is required' }, { status: 400 });
      }

      let currentMatches = await bcrypt.compare(parsed.data.currentPassword, user.passwordHash);
      if (
        !currentMatches &&
        user.tempPasswordHash &&
        user.tempPasswordExpiresAt &&
        user.tempPasswordExpiresAt > new Date()
      ) {
        currentMatches = await bcrypt.compare(parsed.data.currentPassword, user.tempPasswordHash);
      }
      if (!currentMatches) {
        return NextResponse.json({ success: false, error: 'Current password is incorrect' }, { status: 400 });
      }

      const newHash = await bcrypt.hash(parsed.data.newPassword, 12);
      await prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash: newHash,
          tempPasswordHash: null,
          tempPasswordExpiresAt: null,
          mustResetPassword: false,
        },
      });
      return NextResponse.json({ success: true, data: { changed: true } });
    }

    const parsed = tempSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({ where: { email: parsed.data.email.toLowerCase() } });
    if (!user || !user.tempPasswordHash || !user.tempPasswordExpiresAt || user.tempPasswordExpiresAt <= new Date()) {
      return NextResponse.json({ success: false, error: 'Temporary password is invalid or expired' }, { status: 400 });
    }

    const tempMatches = await bcrypt.compare(parsed.data.tempPassword, user.tempPasswordHash);
    if (!tempMatches) {
      return NextResponse.json({ success: false, error: 'Temporary password is incorrect' }, { status: 400 });
    }

    const newHash = await bcrypt.hash(parsed.data.newPassword, 12);
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: newHash,
        tempPasswordHash: null,
        tempPasswordExpiresAt: null,
        mustResetPassword: false,
      },
    });

    return NextResponse.json({ success: true, data: { changed: true } });
  } catch (error) {
    console.error('Change password error:', error);
    return NextResponse.json({ success: false, error: 'Failed to change password' }, { status: 500 });
  }
}
