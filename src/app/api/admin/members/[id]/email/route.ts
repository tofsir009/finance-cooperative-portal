import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';

const emailSchema = z.object({
  email: z.string().email(),
});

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
    const parsed = emailSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const updated = await prisma.user.update({
      where: { id },
      data: { email: parsed.data.email.toLowerCase() },
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    console.error('Update member email error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update member email' }, { status: 500 });
  }
}
