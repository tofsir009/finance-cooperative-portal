import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { z } from 'zod';
import { notifyUsers, getAllActiveMemberIds } from '@/lib/notifications';

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const [polls, activeMembers] = await Promise.all([
      prisma.poll.findMany({
        orderBy: { createdAt: 'desc' },
        include: {
          _count: { select: { votes: true } },
        },
      }),
      prisma.user.count({ where: { status: 'ACTIVE', deletedAt: null } }),
    ]);

    const pollsWithParticipation = polls.map((p) => ({
      ...p,
      totalEligibleMembers: activeMembers,
    }));

    return NextResponse.json({ success: true, data: pollsWithParticipation });
  } catch (error) {
    console.error('Get polls error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch polls' }, { status: 500 });
  }
}

const createPollSchema = z.object({
  title: z.string().min(3),
  description: z.string().optional(),
  pollType: z.enum(['PUBLIC', 'ANONYMOUS']),
  decisionCategory: z.enum([
    'GENERAL',
    'POLICY',
    'NEW_MEMBER',
    'INVESTMENT_APPROVAL',
    'DISSOLUTION',
    'OTHER',
  ]),
  options: z.array(z.string().min(1)).min(2),
  endDate: z.string(),
  thresholdPass: z.number().optional(),
  thresholdFail: z.number().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'SUPER_ADMIN')) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = createPollSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const poll = await prisma.poll.create({
      data: {
        title: parsed.data.title,
        description: parsed.data.description,
        pollType: parsed.data.pollType,
        decisionCategory: parsed.data.decisionCategory,
        options: JSON.stringify(parsed.data.options),
        endDate: new Date(parsed.data.endDate),
        thresholdPass: parsed.data.thresholdPass ?? 60,
        thresholdFail: parsed.data.thresholdFail ?? 50,
        createdById: session.user.id,
      },
    });

    // Fire-and-forget: notify all active members about new poll
    getAllActiveMemberIds(prisma)
      .then((ids) =>
        notifyUsers(prisma, ids, {
          title: 'New Poll',
          body: `'${poll.title}' — vote now`,
          notificationType: 'POLL_OPENED',
          referenceType: 'poll',
          referenceId: poll.id,
        })
      )
      .catch((e) => console.error('Notify poll error:', e));

    return NextResponse.json({ success: true, data: poll });
  } catch (error) {
    console.error('Create poll error:', error);
    return NextResponse.json({ success: false, error: 'Failed to create poll' }, { status: 500 });
  }
}
