import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import bcrypt from 'bcrypt';
import { z } from 'zod';

const LOCK_WINDOW_MS = 30 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 5;

const loginSchema = z.object({
  identifier: z.string().min(1),
  password: z.string().min(1),
});

async function getConsecutiveFailedAttempts(actorType: 'super_admin' | 'user', actorId: string) {
  const since = new Date(Date.now() - LOCK_WINDOW_MS);
  const latestSuccess = await prisma.loginHistory.findFirst({
    where: { actorType, actorId, status: 'SUCCESS', attemptedAt: { gte: since } },
    orderBy: { attemptedAt: 'desc' },
    select: { attemptedAt: true },
  });

  const lockStart = latestSuccess?.attemptedAt && latestSuccess.attemptedAt > since
    ? latestSuccess.attemptedAt
    : since;

  return prisma.loginHistory.count({
    where: { actorType, actorId, status: 'FAILED', attemptedAt: { gte: lockStart } },
  });
}

function getClientMeta(request: NextRequest) {
  const forwarded = request.headers.get('x-forwarded-for');
  return {
    ipAddress: forwarded ? forwarded.split(',')[0]!.trim() : request.headers.get('x-real-ip'),
    userAgent: request.headers.get('user-agent'),
  };
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const meta = getClientMeta(request);
    const identifier = parsed.data.identifier.trim();
    const isSuperAdmin = identifier.toUpperCase().startsWith('SYNERZY-');

    if (isSuperAdmin) {
      const superAdmin = await prisma.superAdmin.findUnique({
        where: { systemId: identifier.toUpperCase() },
      });
      if (!superAdmin) {
        return NextResponse.json({ success: false, error: 'Invalid credentials' }, { status: 401 });
      }

      const failedAttempts = await getConsecutiveFailedAttempts('super_admin', superAdmin.id);
      if (failedAttempts >= MAX_FAILED_ATTEMPTS) {
        return NextResponse.json(
          { success: false, error: 'Account is locked for 30 minutes due to multiple failed login attempts.' },
          { status: 423 }
        );
      }

      const valid = await bcrypt.compare(parsed.data.password, superAdmin.passwordHash);
      if (!valid) {
        await prisma.loginHistory.create({
          data: {
            actorType: 'super_admin',
            actorId: superAdmin.id,
            status: 'FAILED',
            failureReason: 'Invalid password',
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
          },
        });
        return NextResponse.json({ success: false, error: 'Invalid credentials' }, { status: 401 });
      }

      await prisma.loginHistory.create({
        data: {
          actorType: 'super_admin',
          actorId: superAdmin.id,
          status: 'SUCCESS',
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
      });

      return NextResponse.json({
        success: true,
        data: {
          id: superAdmin.id,
          name: superAdmin.name,
          role: 'SUPER_ADMIN',
          mustResetPassword: false,
        },
        message: 'Use NextAuth signIn to establish session cookie.',
      });
    }

    const user = await prisma.user.findUnique({
      where: { email: identifier.toLowerCase() },
    });
    if (!user) {
      return NextResponse.json({ success: false, error: 'Invalid credentials' }, { status: 401 });
    }

    const failedAttempts = await getConsecutiveFailedAttempts('user', user.id);
    if (failedAttempts >= MAX_FAILED_ATTEMPTS) {
      return NextResponse.json(
        { success: false, error: 'Account is locked for 30 minutes due to multiple failed login attempts.' },
        { status: 423 }
      );
    }

    if (user.status === 'RESTRICTED') {
      return NextResponse.json(
        {
          success: false,
          error:
            'Your portal access has been temporarily suspended. Please contact the management committee.',
        },
        { status: 403 }
      );
    }

    let valid = false;
    let authenticatedUsingTemp = false;
    if (user.tempPasswordHash && user.tempPasswordExpiresAt && user.tempPasswordExpiresAt > new Date()) {
      valid = await bcrypt.compare(parsed.data.password, user.tempPasswordHash);
      authenticatedUsingTemp = valid;
    }
    if (!valid) {
      valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
    }

    if (!valid) {
      await prisma.loginHistory.create({
        data: {
          actorType: 'user',
          actorId: user.id,
          status: 'FAILED',
          failureReason: 'Invalid password',
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
      });
      return NextResponse.json({ success: false, error: 'Invalid credentials' }, { status: 401 });
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        tempPasswordHash: authenticatedUsingTemp ? null : undefined,
        tempPasswordExpiresAt: authenticatedUsingTemp ? null : undefined,
        mustResetPassword: authenticatedUsingTemp ? true : user.mustResetPassword,
      },
    });

    await prisma.loginHistory.create({
      data: {
        actorType: 'user',
        actorId: user.id,
        status: 'SUCCESS',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });

    return NextResponse.json({
      success: true,
      data: {
        id: updated.id,
        memberId: updated.memberId,
        name: updated.nameEnglish,
        role: updated.role,
        status: updated.status,
        mustResetPassword: updated.mustResetPassword,
      },
      message: 'Use NextAuth signIn to establish session cookie.',
    });
  } catch (error) {
    console.error('Login endpoint error:', error);
    return NextResponse.json({ success: false, error: 'Failed to process login' }, { status: 500 });
  }
}
