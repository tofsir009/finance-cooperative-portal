import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';

const createShareholderSchema = z.object({
  investorName: z.string().min(1),
  investorType: z.enum(['MEMBER', 'EXTERNAL']),
  memberId: z.string().optional().nullable(),
  sharesCount: z.number().int().min(0).optional(),
  capitalContributed: z.number().positive(),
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

    const shareholders = await prisma.investmentShareholder.findMany({
      where: { investmentId: id },
      orderBy: { createdAt: 'asc' },
    });

    return NextResponse.json({ success: true, data: shareholders });
  } catch (error) {
    console.error('Get shareholders error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch shareholders' }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'SUPER_ADMIN')) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const investment = await prisma.investment.findUnique({ where: { id } });
    if (!investment) {
      return NextResponse.json({ success: false, error: 'Investment not found' }, { status: 404 });
    }

    const body = await request.json();
    const parsed = createShareholderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const ownershipPct = (parsed.data.capitalContributed / investment.totalAssetValue) * 100;
    const created = await prisma.investmentShareholder.create({
      data: {
        investmentId: id,
        investorName: parsed.data.investorName,
        investorType: parsed.data.investorType,
        memberId: parsed.data.memberId ?? null,
        sharesCount: parsed.data.sharesCount ?? 0,
        capitalContributed: parsed.data.capitalContributed,
        ownershipPct,
      },
    });

    return NextResponse.json({ success: true, data: created });
  } catch (error) {
    console.error('Create shareholder error:', error);
    return NextResponse.json({ success: false, error: 'Failed to create shareholder' }, { status: 500 });
  }
}
