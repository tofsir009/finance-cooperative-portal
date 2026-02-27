import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { resolveActorUserId } from '@/lib/actor';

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

        const actorUserId = await resolveActorUserId(session.user);

        const comment = await prisma.comment.findUnique({
            where: { id },
            include: { likes: { where: { memberId: actorUserId } } },
        });

        if (!comment || comment.deletedAt) {
            return NextResponse.json({ success: false, error: 'Comment not found' }, { status: 404 });
        }

        const hasLiked = comment.likes.length > 0;

        await prisma.$transaction(async (tx) => {
            if (hasLiked) {
                await tx.commentLike.delete({
                    where: {
                        commentId_memberId: {
                            commentId: id,
                            memberId: actorUserId,
                        },
                    },
                });
                await tx.comment.update({
                    where: { id },
                    data: { likesCount: { decrement: 1 } },
                });
            } else {
                await tx.commentLike.create({
                    data: {
                        commentId: id,
                        memberId: actorUserId,
                    },
                });
                await tx.comment.update({
                    where: { id },
                    data: { likesCount: { increment: 1 } },
                });
            }
        });

        return NextResponse.json({ success: true, data: { liked: !hasLiked } });
    } catch (error) {
        console.error('Toggle comment like error:', error);
        return NextResponse.json({ success: false, error: 'Failed to toggle like' }, { status: 500 });
    }
}
