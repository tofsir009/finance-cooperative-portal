import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';

const updateShareholderSchema = z.object({
  investorName: z.string().min(1).optional(),
  sharesCount: z.number().int().min(0).optional(),
  capitalContributed: z.number().positive().optional(),
});

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; sid: string }> }
) {
  try {
    const { id, sid } = await params;
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'SUPER_ADMIN')) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const investment = await prisma.investment.findUnique({ where: { id } });
    if (!investment) {
      return NextResponse.json({ success: false, error: 'Investment not found' }, { status: 404 });
    }

    const body = await request.json();
    const parsed = updateShareholderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const ownershipPct = parsed.data.capitalContributed
      ? (parsed.data.capitalContributed / investment.totalAssetValue) * 100
      : undefined;

    const updated = await prisma.investmentShareholder.updateMany({
      where: { id: sid, investmentId: id },
      data: {
        investorName: parsed.data.investorName,
        sharesCount: parsed.data.sharesCount,
        capitalContributed: parsed.data.capitalContributed,
        ownershipPct,
      },
    });

    return NextResponse.json({ success: true, data: { updated: updated.count } });
  } catch (error) {
    console.error('Update shareholder error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update shareholder' }, { status: 500 });
  }
}
