import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const unreadOnly = request.nextUrl.searchParams.get('unread') === 'true';
    const limitQuery = request.nextUrl.searchParams.get('limit');
    let takeLimit = 30;
    if (limitQuery) {
      const parsedLim = parseInt(limitQuery, 10);
      if (!isNaN(parsedLim) && parsedLim > 0) takeLimit = parsedLim;
    }

    const isSuperAdmin = session.user.role === 'SUPER_ADMIN';
    const notifications = await prisma.notification.findMany({
      where: isSuperAdmin
        ? {}
        : {
          recipientId: session.user.id,
          ...(unreadOnly ? { isRead: false } : {}),
        },
      orderBy: { createdAt: 'desc' },
      take: takeLimit,
    });

    return NextResponse.json({ success: true, data: notifications });
  } catch (error) {
    console.error('Get notifications error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch notifications' }, { status: 500 });
  }
}
