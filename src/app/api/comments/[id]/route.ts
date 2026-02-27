import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { z } from 'zod';

const updateCommentSchema = z.object({
  body: z.string().min(1),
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

    const comment = await prisma.comment.findFirst({
      where: { id, deletedAt: null },
      include: {
        member: { select: { id: true, memberId: true, nameEnglish: true } },
        discussion: { select: { id: true, title: true, isClosed: true } },
        replies: {
          where: { deletedAt: null },
          include: { member: { select: { id: true, memberId: true, nameEnglish: true } } },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!comment) {
      return NextResponse.json({ success: false, error: 'Comment not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: comment });
  } catch (error) {
    console.error('Get comment error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch comment' }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const existing = await prisma.comment.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) {
      return NextResponse.json({ success: false, error: 'Comment not found' }, { status: 404 });
    }

    const canModerate = session.user.role === 'ADMIN' || session.user.role === 'SUPER_ADMIN';
    if (existing.memberId !== session.user.id && !canModerate) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const parsed = updateCommentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const updated = await prisma.comment.update({
      where: { id },
      data: { body: parsed.data.body },
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    console.error('Update comment error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update comment' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const existing = await prisma.comment.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) {
      return NextResponse.json({ success: false, error: 'Comment not found' }, { status: 404 });
    }

    const canModerate = session.user.role === 'ADMIN' || session.user.role === 'SUPER_ADMIN';
    if (existing.memberId !== session.user.id && !canModerate) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }

    const updated = await prisma.comment.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        deletedById: session.user.id,
      },
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    console.error('Delete comment error:', error);
    return NextResponse.json({ success: false, error: 'Failed to delete comment' }, { status: 500 });
  }
}
