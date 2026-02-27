import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { prisma } from '@/lib/prisma';

export async function POST(request: NextRequest) {
  try {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    if (!token?.jti) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const authSession = await prisma.authSession.findUnique({
      where: { jti: token.jti as string },
    });
    if (!authSession || authSession.revokedAt || authSession.expiresAt <= new Date()) {
      return NextResponse.json({ success: false, error: 'Session expired' }, { status: 401 });
    }

    await prisma.authSession.update({
      where: { jti: token.jti as string },
      data: { lastUsedAt: new Date() },
    });

    return NextResponse.json({
      success: true,
      data: {
        refreshed: true,
        accessValidForSeconds: 24 * 60 * 60,
        sessionExpiresAt: authSession.expiresAt,
      },
    });
  } catch (error) {
    console.error('Refresh error:', error);
    return NextResponse.json({ success: false, error: 'Failed to refresh session' }, { status: 500 });
  }
}
