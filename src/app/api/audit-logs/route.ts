import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== 'FINANCE_ADMIN' && session.user.role !== 'SUPER_ADMIN')) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const action = request.nextUrl.searchParams.get('action') ?? undefined;
    const entityType = request.nextUrl.searchParams.get('entityType') ?? undefined;
    const actorId = request.nextUrl.searchParams.get('actorId') ?? undefined;
    const limit = Math.min(Number(request.nextUrl.searchParams.get('limit') ?? 200), 500);

    const logs = await prisma.auditLog.findMany({
      where: {
        ...(action ? { action } : {}),
        ...(entityType ? { entityType } : {}),
        ...(actorId ? { actorId } : {}),
      },
      orderBy: { performedAt: 'desc' },
      take: Number.isFinite(limit) ? limit : 200,
    });

    return NextResponse.json({ success: true, data: logs });
  } catch (error) {
    console.error('Get audit logs error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch audit logs' }, { status: 500 });
  }
}
