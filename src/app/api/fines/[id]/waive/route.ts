import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';

const waiveSchema = z.object({
  reason: z.string().min(3),
});

export async function POST(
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
    const parsed = waiveSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const fine = await prisma.fine.findUnique({ where: { id } });
    if (!fine) {
      return NextResponse.json({ success: false, error: 'Fine not found' }, { status: 404 });
    }

    const updated = await prisma.fine.update({
      where: { id },
      data: {
        status: 'WAIVED',
        waivedBy: session.user.id,
        waivedAt: new Date(),
        waiverReason: parsed.data.reason,
      },
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    console.error('Waive fine error:', error);
    return NextResponse.json({ success: false, error: 'Failed to waive fine' }, { status: 500 });
  }
}
