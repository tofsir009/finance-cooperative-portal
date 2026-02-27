import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { prisma } from '@/lib/prisma';

export async function POST(request: NextRequest) {
  try {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    if (!token?.jti) {
      return NextResponse.json({ success: true, data: { loggedOut: true } });
    }

    await prisma.authSession.updateMany({
      where: { jti: token.jti as string, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    return NextResponse.json({ success: true, data: { loggedOut: true } });
  } catch (error) {
    console.error('Logout error:', error);
    return NextResponse.json({ success: false, error: 'Failed to logout' }, { status: 500 });
  }
}
