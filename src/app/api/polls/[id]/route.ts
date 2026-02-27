import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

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

    const poll = await prisma.poll.findUnique({
      where: { id },
      include: {
        votes: {
          include: { member: { select: { id: true, memberId: true, nameEnglish: true } } },
          orderBy: { votedAt: 'desc' },
        },
      },
    });

    if (!poll) {
      return NextResponse.json({ success: false, error: 'Poll not found' }, { status: 404 });
    }

    const options = JSON.parse(poll.options) as string[];
    const counts = options.reduce<Record<string, number>>((acc, option) => {
      acc[option] = 0;
      return acc;
    }, {});

    for (const vote of poll.votes) {
      counts[vote.selectedOption] = (counts[vote.selectedOption] ?? 0) + 1;
    }

    const data =
      poll.pollType === 'ANONYMOUS'
        ? {
          ...poll,
          votes: undefined,
          voteCounts: counts,
          totalVotes: poll.votes.length,
        }
        : {
          ...poll,
          voteCounts: counts,
          totalVotes: poll.votes.length,
        };

    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error('Get poll error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch poll' }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    if (!body.title || typeof body.title !== 'string' || body.title.length < 3) {
      return NextResponse.json({ success: false, error: 'Title must be at least 3 characters' }, { status: 400 });
    }

    const poll = await prisma.poll.update({
      where: { id },
      data: {
        title: body.title,
        description: body.description ?? null,
      },
    });

    return NextResponse.json({ success: true, data: poll });
  } catch (error) {
    console.error('Update poll error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update poll' }, { status: 500 });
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

    await prisma.$transaction(async (tx) => {
      await tx.pollVote.deleteMany({ where: { pollId: id } });
      await tx.poll.delete({ where: { id } });
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Delete poll error:', error);
    return NextResponse.json({ success: false, error: 'Failed to delete poll' }, { status: 500 });
  }
}
