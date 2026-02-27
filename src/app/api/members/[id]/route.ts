import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { z } from 'zod';
import { decryptText, encryptText } from '@/lib/crypto';

const nomineeSchema = z.object({
  nomineeName: z.string().min(1),
  relationship: z.string().min(1),
  sharePercentage: z.number().positive().max(100),
  mobile: z.string().optional().nullable(),
  presentAddress: z.string().optional().nullable(),
  permanentAddress: z.string().optional().nullable(),
  bankName: z.string().optional().nullable(),
  bankBranch: z.string().optional().nullable(),
  bankAccount: z.string().optional().nullable(),
});

const updateMemberSchema = z.object({
  nameBangla: z.string().min(1).optional(),
  nameEnglish: z.string().min(1).optional(),
  fatherName: z.string().optional().nullable(),
  motherName: z.string().optional().nullable(),
  dateOfBirth: z.string().optional().nullable(),
  nidNumber: z.string().optional().nullable(),
  presentAddress: z.string().optional().nullable(),
  permanentAddress: z.string().optional().nullable(),
  profession: z.string().optional().nullable(),
  mobile: z.string().optional(),
  email: z.string().email().optional(),
  sharesCount: z.number().int().min(1).max(2).optional(),
  status: z.enum(['ACTIVE', 'LATE', 'WARNED', 'RESTRICTED', 'CANCELLED']).optional(),
  nominees: z.array(nomineeSchema).max(2).optional(),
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

    const member = await prisma.user.findFirst({
      where: { id, deletedAt: null },
      include: {
        nominees: true,
        contributions: {
          include: { cycle: true, holder: true },
          orderBy: { cycle: { cycleMonth: 'desc' } },
        },
        loans: true,
        fines: { include: { cycle: true }, orderBy: { createdAt: 'desc' } },
      },
    });

    if (!member) {
      return NextResponse.json({ success: false, error: 'Member not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      data: {
        ...member,
        nidNumber: member.nidNumber ? decryptText(member.nidNumber) : null,
      },
    });
  } catch (error) {
    console.error('Get member detail error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch member' }, { status: 500 });
  }
}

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

    const body = await request.json();
    const parsed = updateMemberSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    if (parsed.data.nominees && parsed.data.nominees.length > 0) {
      const totalNomineeShare = parsed.data.nominees.reduce(
        (sum, nominee) => sum + nominee.sharePercentage,
        0
      );
      if (Math.abs(totalNomineeShare - 100) > 0.0001) {
        return NextResponse.json(
          { success: false, error: 'Nominee share percentages must total 100%' },
          { status: 400 }
        );
      }
    }

    const { nominees, ...memberData } = parsed.data;

    const updated = await prisma.$transaction(async (tx) => {
      if (nominees) {
        await tx.nominee.deleteMany({ where: { memberId: id } });
        if (nominees.length > 0) {
          await tx.nominee.createMany({
            data: nominees.map((nominee) => ({
              memberId: id,
              nomineeName: nominee.nomineeName,
              relationship: nominee.relationship,
              sharePercentage: nominee.sharePercentage,
              mobile: nominee.mobile ?? null,
              presentAddress: nominee.presentAddress ?? null,
              permanentAddress: nominee.permanentAddress ?? null,
              bankName: nominee.bankName ?? null,
              bankBranch: nominee.bankBranch ?? null,
              bankAccount: nominee.bankAccount ?? null,
            })),
          });
        }
      }

      return tx.user.update({
        where: { id },
        data: {
          ...memberData,
          email: memberData.email?.toLowerCase(),
          nidNumber:
            memberData.nidNumber !== undefined
              ? memberData.nidNumber
                ? encryptText(memberData.nidNumber)
                : null
              : undefined,
          dateOfBirth: memberData.dateOfBirth ? new Date(memberData.dateOfBirth) : undefined,
        },
        include: { nominees: true },
      });
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    console.error('Update member error:', error);
    return NextResponse.json({ success: false, error: 'Failed to update member' }, { status: 500 });
  }
}
