import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { notifyUsers, getAllActiveMemberIds } from '@/lib/notifications';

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

    const isSuperAdmin = session.user.role === 'SUPER_ADMIN';
    // Allow optional force-close flag in request body
    const body = await request.json().catch(() => ({}));
    const forceClose = Boolean(body?.forceClose);

    const poll = await prisma.poll.findUnique({
      where: { id },
      include: { votes: true },
    });
    if (!poll) {
      return NextResponse.json({ success: false, error: 'Poll not found' }, { status: 404 });
    }

    const activeMembers = await prisma.user.count({
      where: { status: 'ACTIVE', deletedAt: null },
    });

    const totalVotes = poll.votes.length;
    const participationPct = activeMembers > 0 ? (totalVotes / activeMembers) * 100 : 0;

    // Enforce 90% participation minimum — Super Admin can force-close regardless
    if (!isSuperAdmin && !forceClose && participationPct < 90) {
      return NextResponse.json(
        {
          success: false,
          error: `Minimum 90% member participation required to close this poll. Current participation: ${participationPct.toFixed(1)}% (${totalVotes}/${activeMembers} members voted).`,
          data: { participationPct, totalVotes, activeMembers },
        },
        { status: 400 }
      );
    }

    const options = JSON.parse(poll.options) as string[];
    const counts = options.reduce<Record<string, number>>((acc, option) => {
      acc[option] = 0;
      return acc;
    }, {});
    for (const vote of poll.votes) {
      counts[vote.selectedOption] = (counts[vote.selectedOption] ?? 0) + 1;
    }

    const [winningOption, winningVotes] =
      Object.entries(counts).sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
    const resultPercentage = totalVotes > 0 ? (winningVotes / totalVotes) * 100 : 0;

    let status: 'CLOSED' | 'PASSED' | 'FAILED' | 'MANAGEMENT_DECISION' = 'CLOSED';
    if (poll.decisionCategory === 'DISSOLUTION') {
      const unanimous = winningVotes === activeMembers && totalVotes === activeMembers;
      status = unanimous ? 'PASSED' : 'FAILED';
    } else if (resultPercentage >= poll.thresholdPass) {
      status = 'PASSED';
    } else if (resultPercentage <= poll.thresholdFail) {
      status = 'FAILED';
    } else {
      status = 'MANAGEMENT_DECISION';
    }

    const updated = await prisma.poll.update({
      where: { id },
      data: {
        status,
        winningOption,
        resultPercentage,
      },
    });

    // Fire-and-forget: notify all active members about poll closed
    getAllActiveMemberIds(prisma)
      .then((ids) =>
        notifyUsers(prisma, ids, {
          title: 'Poll Closed',
          body: `'${poll.title}' has been closed`,
          notificationType: 'POLL_CLOSED',
          referenceType: 'poll',
          referenceId: id,
        })
      )
      .catch((e) => console.error('Notify poll close error:', e));

    return NextResponse.json({ success: true, data: { ...updated, participationPct, totalVotes, activeMembers } });
  } catch (error) {
    console.error('Close poll error:', error);
    return NextResponse.json({ success: false, error: 'Failed to close poll' }, { status: 500 });
  }
}
