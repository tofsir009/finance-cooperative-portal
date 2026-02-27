import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { z } from 'zod';
import { resolveActorUserId } from '@/lib/actor';
import { notifyUsers, getAllActiveMemberIds } from '@/lib/notifications';

const createDiscussionSchema = z.object({
  title: z.string().min(3),
  body: z.string().min(3),
  category: z.enum(['INVESTMENT', 'POLICY', 'GENERAL', 'ANNOUNCEMENT']),
});

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const discussions = await prisma.discussion.findMany({
      where: { deletedAt: null },
      orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }],
      include: {
        createdBy: true,
        _count: { select: { comments: true } },
      },
    });

    return NextResponse.json({ success: true, data: discussions });
  } catch (error) {
    console.error('Get discussions error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch discussions' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'SUPER_ADMIN')) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = createDiscussionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }
    const actorUserId = await resolveActorUserId(session.user);

    const discussion = await prisma.discussion.create({
      data: {
        title: parsed.data.title,
        body: parsed.data.body,
        category: parsed.data.category,
        createdById: actorUserId,
      },
    });

    // Fire-and-forget: notify all active members about new discussion
    getAllActiveMemberIds(prisma)
      .then((ids) =>
        notifyUsers(prisma, ids, {
          title: 'New Discussion',
          body: `'${discussion.title}' has been opened`,
          notificationType: 'DISCUSSION_OPENED',
          referenceType: 'discussion',
          referenceId: discussion.id,
        })
      )
      .catch((e) => console.error('Notify discussion error:', e));

    return NextResponse.json({ success: true, data: discussion });
  } catch (error) {
    console.error('Create discussion error:', error);
    return NextResponse.json({ success: false, error: 'Failed to create discussion' }, { status: 500 });
  }
}
