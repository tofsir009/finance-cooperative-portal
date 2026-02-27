import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { z } from 'zod';
import { resolveActorUserId } from '@/lib/actor';
import { notifyUsers, getAllActiveMemberIds } from '@/lib/notifications';

const createCommentSchema = z.object({
  body: z.string().min(1),
  parentId: z.string().nullable().optional(),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = createCommentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const discussion = await prisma.discussion.findFirst({
      where: { id, deletedAt: null },
      select: { id: true, isClosed: true, title: true },
    });
    if (!discussion) {
      return NextResponse.json({ success: false, error: 'Discussion not found' }, { status: 404 });
    }
    if (discussion.isClosed) {
      return NextResponse.json(
        { success: false, error: 'Discussion is closed. New comments are disabled.' },
        { status: 400 }
      );
    }

    let finalParentId = parsed.data.parentId;

    if (finalParentId) {
      const parent = await prisma.comment.findFirst({
        where: {
          id: finalParentId,
          discussionId: id,
          deletedAt: null,
        },
      });
      if (!parent) {
        return NextResponse.json({ success: false, error: 'Parent comment not found' }, { status: 404 });
      }

      // Enforce 1-depth: if target is already a reply, bubble up to its root
      if (parent.parentId) {
        finalParentId = parent.parentId;
      }
    }

    const actorUserId = await resolveActorUserId(session.user);

    const comment = await prisma.comment.create({
      data: {
        discussionId: id,
        memberId: actorUserId,
        body: parsed.data.body,
        parentId: finalParentId,
      },
      include: {
        member: { select: { id: true, memberId: true, nameEnglish: true } },
      }
    });

    // Fire-and-forget logic for Notifications
    const commenterName = session.user.name || 'A member';

    getAllActiveMemberIds(prisma).then(async (ids) => {
      try {
        if (parsed.data.parentId) {
          // It's a reply (nested or direct parent). Find original comment's author.
          const originalComment = await prisma.comment.findUnique({
            where: { id: parsed.data.parentId },
            select: { memberId: true },
          });

          // 1. Notify the original author personally
          if (originalComment && originalComment.memberId && originalComment.memberId !== actorUserId) {
            await notifyUsers(prisma, [originalComment.memberId], {
              title: 'New Reply',
              body: `${commenterName} replied to your comment`,
              notificationType: 'DISCUSSION_COMMENT',
              referenceType: 'discussion',
              referenceId: id,
            });
          }

          // 2. Notify everyone else generally (exclude actor and original author)
          const others = ids.filter(memb => memb !== actorUserId && memb !== originalComment?.memberId);
          if (others.length > 0) {
            await notifyUsers(prisma, others, {
              title: 'New Comment',
              body: `${commenterName} commented on '${discussion.title}'`,
              notificationType: 'DISCUSSION_COMMENT',
              referenceType: 'discussion',
              referenceId: id,
            });
          }
        } else {
          // Standard Root Comment: Broadcast to all active members (except actor)
          const others = ids.filter(memb => memb !== actorUserId);
          if (others.length > 0) {
            await notifyUsers(prisma, others, {
              title: 'New Comment',
              body: `${commenterName} commented on '${discussion.title}'`,
              notificationType: 'DISCUSSION_COMMENT',
              referenceType: 'discussion',
              referenceId: id,
            });
          }
        }
      } catch (e) {
        console.error('Notify comment error:', e);
      }
    });

    return NextResponse.json({ success: true, data: { ...comment, likesCount: 0, likes: [] } });
  } catch (error) {
    console.error('Create comment error:', error);
    return NextResponse.json({ success: false, error: 'Failed to create comment' }, { status: 500 });
  }
}
