import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';
import { resolveActorUserId } from '@/lib/actor';

const withdrawSchema = z.object({
  amount: z.number().positive(),
  description: z.string().min(5),
});

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== 'FINANCE_ADMIN' && session.user.role !== 'SUPER_ADMIN')) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = withdrawSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const txs = await prisma.emergencyFundTransaction.findMany();
    const balance = txs.reduce((sum, tx) => {
      return sum + (tx.transactionType === 'CREDIT' ? tx.amount : -tx.amount);
    }, 0);

    if (balance < parsed.data.amount) {
      return NextResponse.json({ success: false, error: 'Insufficient emergency fund balance' }, { status: 400 });
    }
    const actorUserId = await resolveActorUserId(session.user);

    const created = await prisma.emergencyFundTransaction.create({
      data: {
        transactionType: 'DEBIT',
        amount: parsed.data.amount,
        description: parsed.data.description,
        referenceType: 'emergency_withdrawal',
        approvedById: actorUserId,
        transactionDate: new Date(),
        createdById: actorUserId,
      },
    });

    return NextResponse.json({ success: true, data: created });
  } catch (error) {
    console.error('Emergency withdrawal error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to process emergency withdrawal' },
      { status: 500 }
    );
  }
}
