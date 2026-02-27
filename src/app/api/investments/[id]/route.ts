import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || session.user.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ success: false, error: 'Unauthorized. Super Admin access required.' }, { status: 403 });
    }

    const { id } = await params;
    const body = await request.json();
    const { title, description, category, model, startDate } = body;

    const investment = await prisma.investment.findUnique({
      where: { id },
    });

    if (!investment) {
      return NextResponse.json({ success: false, error: 'Investment not found' }, { status: 404 });
    }

    const updated = await prisma.investment.update({
      where: { id },
      data: {
        title,
        description,
        category,
        model,
        startDate: startDate ? new Date(startDate) : undefined,
      },
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    console.error('Update investment error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update investment' }, { status: 500 });
  }
}
