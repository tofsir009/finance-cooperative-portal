import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { z } from 'zod';
import { resolveActorUserId } from '@/lib/actor';

const createEntitySchema = z.object({
    name: z.string().min(2),
    initialBalance: z.number().min(0).default(0),
});

export async function GET(request: NextRequest) {
    try {
        const session = await getServerSession(authOptions as any);
        if (!session) {
            return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
        }

        const othersHolder = await prisma.holder.findUnique({
            where: { holderCode: 'OTHERS' },
        });

        if (!othersHolder) {
            return NextResponse.json({ success: false, error: 'Others holder not found' }, { status: 404 });
        }

        const entities = await (prisma as any).otherEntity.findMany({
            where: { holderId: othersHolder.id },
            orderBy: { createdAt: 'desc' },
        });

        return NextResponse.json({ success: true, data: entities });
    } catch (error) {
        console.error('Fetch other entities error:', error);
        return NextResponse.json({ success: false, error: 'Failed to fetch entities' }, { status: 500 });
    }
}

export async function POST(request: NextRequest) {
    try {
        const session = await getServerSession(authOptions as any);
        if (!session || ((session as any).user.role !== 'SUPER_ADMIN' && (session as any).user.role !== 'ADMIN')) {
            return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
        }

        const body = await request.json();
        const parsed = createEntitySchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json(
                { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
                { status: 400 }
            );
        }

        const actorUserId = await resolveActorUserId((session as any).user);
        const { name, initialBalance } = parsed.data;

        const othersHolder = await prisma.holder.findUnique({
            where: { holderCode: 'OTHERS' },
        });

        if (!othersHolder) {
            return NextResponse.json({ success: false, error: 'Others holder not found' }, { status: 404 });
        }

        const newEntity = await prisma.$transaction(async (tx) => {
            // Create the entity
            const entity = await (tx as any).otherEntity.create({
                data: {
                    holderId: othersHolder.id,
                    name,
                    balance: initialBalance,
                },
            });

            // If there is an initial balance, log it as a contribution/extra payment to the Others holder
            if (initialBalance > 0) {
                await (tx as any).holderTransaction.create({
                    data: {
                        holderId: othersHolder.id,
                        transactionType: 'EXTRA_PAYMENT_IN',
                        direction: 'IN',
                        amount: initialBalance,
                        description: `[Initial Balance] for Entity: ${name}`,
                        referenceType: 'OTHER_ENTITY',
                        referenceId: entity.id,
                        otherEntityId: entity.id,
                        transactionDate: new Date(),
                        createdBy: actorUserId,
                    },
                });

                // Note: Holder balance is dynamically calculated in this system, so no explicit update is needed here
            }

            return entity;
        });

        return NextResponse.json({ success: true, data: newEntity });
    } catch (error) {
        console.error('Create other entity error:', error);
        return NextResponse.json({ success: false, error: 'Failed to create entity' }, { status: 500 });
    }
}
