import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { z } from 'zod';
import { resolveActorUserId } from '@/lib/actor';

const updateDiscussionSchema = z.object({
  title: z.string().min(3),
  body: z.string().min(3),
  category: z.enum(['INVESTMENT', 'POLICY', 'GENERAL', 'ANNOUNCEMENT']),
});

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }
    const actorUserId = await resolveActorUserId(session.user);

    const discussion = await prisma.discussion.findFirst({
      where: { id, deletedAt: null },
      include: {
        createdBy: { select: { id: true, memberId: true, nameEnglish: true } },
        comments: {
          where: { deletedAt: null },
          include: {
            member: { select: { id: true, memberId: true, nameEnglish: true } },
            likes: { where: { memberId: actorUserId }, select: { id: true } }
          },
          orderBy: [
            { likesCount: 'desc' },
            { createdAt: 'desc' },
          ],
        },
      },
    });

    if (!discussion) {
      return NextResponse.json({ success: false, error: 'Discussion not found' }, { status: 404 });
    }

    const commentMap = new Map<
      string,
      (typeof discussion.comments)[number] & { replies: unknown[] }
    >();
    for (const comment of discussion.comments) {
      commentMap.set(comment.id, { ...comment, replies: [] });
    }

    const roots: Array<(typeof discussion.comments)[number] & { replies: unknown[] }> = [];
    for (const comment of discussion.comments) {
      const current = commentMap.get(comment.id);
      if (!current) continue;

      if (comment.parentId) {
        const parent = commentMap.get(comment.parentId);
        if (parent) {
          parent.replies.push(current);
          continue;
        }
      }
      roots.push(current);
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          ...discussion,
          commentTree: roots,
          commentCount: discussion.comments.length,
        },
      },
      {
        headers: {
          'Cache-Control': 's-maxage=15, stale-while-revalidate=59',
        },
      }
    );
  } catch (error) {
    console.error('Get discussion error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch discussion' }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'SUPER_ADMIN')) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = updateDiscussionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const updated = await prisma.discussion.update({
      where: { id },
      data: parsed.data,
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    console.error('Update discussion error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update discussion' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const existing = await prisma.discussion.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) {
      return NextResponse.json({ success: false, error: 'Discussion not found' }, { status: 404 });
    }

    const deleted = await prisma.discussion.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        deletedById: session.user.id,
      },
    });

    return NextResponse.json({ success: true, data: deleted });
  } catch (error) {
    console.error('Delete discussion error:', error);
    return NextResponse.json({ success: false, error: 'Failed to delete discussion' }, { status: 500 });
  }
}
