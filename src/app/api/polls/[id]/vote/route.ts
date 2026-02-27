import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { z } from 'zod';
import { resolveActorUserId, normalizeRole } from '@/lib/actor';

const voteSchema = z.object({
  option: z.string().min(1),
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
    const actorUserId = await resolveActorUserId(session.user);
    const isSuperAdmin = normalizeRole(session.user.role) === 'SUPER_ADMIN';

    // Super Admin is not allowed to vote — they can only open/close polls
    if (isSuperAdmin) {
      return NextResponse.json(
        { success: false, error: 'Super Admin cannot vote in polls. Super Admin can only open or close polls.' },
        { status: 403 }
      );
    }

    const voter = await prisma.user.findUnique({
      where: { id: actorUserId },
      select: { id: true, status: true, deletedAt: true },
    });
    if (!voter || voter.deletedAt) {
      return NextResponse.json({ success: false, error: 'Member not found' }, { status: 404 });
    }
    if (voter.status !== 'ACTIVE') {
      return NextResponse.json(
        { success: false, error: 'Only active members can vote' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const parsed = voteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const poll = await prisma.poll.findUnique({
      where: { id },
      include: { votes: true },
    });
    if (!poll) {
      return NextResponse.json({ success: false, error: 'Poll not found' }, { status: 404 });
    }
    if (poll.status !== 'ACTIVE') {
      return NextResponse.json({ success: false, error: 'Poll is not active' }, { status: 400 });
    }
    if (new Date() > poll.endDate) {
      return NextResponse.json({ success: false, error: 'Poll has already ended' }, { status: 400 });
    }

    const options = JSON.parse(poll.options) as string[];
    if (!options.includes(parsed.data.option)) {
      return NextResponse.json({ success: false, error: 'Invalid option selected' }, { status: 400 });
    }

    const existingVote = await prisma.pollVote.findUnique({
      where: { pollId_memberId: { pollId: id, memberId: actorUserId } },
    });
    if (existingVote) {
      return NextResponse.json({ success: false, error: 'Vote already cast' }, { status: 400 });
    }

    await prisma.pollVote.create({
      data: {
        pollId: id,
        memberId: actorUserId,
        selectedOption: parsed.data.option,
      },
    });

    const refreshed = await prisma.pollVote.findMany({
      where: { pollId: id },
      select: { selectedOption: true },
    });

    const counts = options.reduce<Record<string, number>>((acc, option) => {
      acc[option] = 0;
      return acc;
    }, {});

    for (const vote of refreshed) {
      counts[vote.selectedOption] = (counts[vote.selectedOption] ?? 0) + 1;
    }

    const totalVotes = refreshed.length;
    const [leadingOption, leadingCount] =
      Object.entries(counts).sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
    const resultPercentage = totalVotes > 0 ? (leadingCount / totalVotes) * 100 : 0;

    // Check if all active members have voted — if so, auto-close and evaluate result
    const activeMembers = await prisma.user.count({
      where: { status: 'ACTIVE', deletedAt: null },
    });

    let finalStatus: any = poll.status;
    if (totalVotes >= activeMembers) {
      // All members have voted — auto-evaluate result
      const options = JSON.parse(poll.options) as string[];
      const [winnerOpt, winnerCount] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
      const winnerPct = totalVotes > 0 ? ((winnerCount as number) / totalVotes) * 100 : 0;

      if (poll.decisionCategory === 'DISSOLUTION') {
        const unanimous = (winnerCount as number) === activeMembers && totalVotes === activeMembers;
        finalStatus = unanimous ? 'PASSED' : 'FAILED';
      } else if (winnerPct >= poll.thresholdPass) {
        finalStatus = 'PASSED';
      } else if (winnerPct <= poll.thresholdFail) {
        finalStatus = 'FAILED';
      } else {
        finalStatus = 'MANAGEMENT_DECISION';
      }

      await prisma.poll.update({
        where: { id },
        data: {
          winningOption: leadingOption,
          resultPercentage,
          status: finalStatus as any,
        },
      });
    } else {
      await prisma.poll.update({
        where: { id },
        data: {
          winningOption: leadingOption,
          resultPercentage,
        },
      });
    }

    return NextResponse.json({
      success: true,
      data: {
        pollId: id,
        totalVotes,
        voteCounts: counts,
        winningOption: leadingOption,
        activeMembers,
        participationPct: activeMembers > 0 ? (totalVotes / activeMembers) * 100 : 0,
        autoClosed: totalVotes >= activeMembers,
        pollStatus: finalStatus,
      },
    });
  } catch (error) {
    console.error('Vote poll error:', error);
    return NextResponse.json({ success: false, error: 'Failed to submit vote' }, { status: 500 });
  }
}
