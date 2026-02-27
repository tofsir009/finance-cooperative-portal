import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import bcrypt from 'bcrypt';
import { encryptText } from '@/lib/crypto';
import { z } from 'zod';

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

const createMemberSchema = z.object({
  nameBangla: z.string().min(1),
  nameEnglish: z.string().min(1),
  fatherName: z.string().optional().nullable(),
  motherName: z.string().optional().nullable(),
  dateOfBirth: z.string().optional().nullable(),
  nidNumber: z.string().optional().nullable(),
  presentAddress: z.string().optional().nullable(),
  permanentAddress: z.string().optional().nullable(),
  profession: z.string().optional().nullable(),
  mobile: z.string().min(1),
  email: z.string().email(),
  sharesCount: z.number().int().min(1).max(2).default(1),
  membershipStart: z.string().optional().nullable(),
  nominees: z.array(nomineeSchema).max(2).optional(),
});

// GET - List all members
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const members = await prisma.user.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: 'desc' },
      include: {
        nominees: true,
        contributions: {
          include: {
            cycle: true,
          },
          orderBy: { cycle: { cycleMonth: 'desc' } },
        },
      },
    });

    // Calculate last paid month for each member
    const membersWithLastPaid = members.map((member) => {
      const paidContributions = member.contributions.filter(c => c.status === 'PAID' || c.status === 'LATE');
      const lastPaid = paidContributions[0];

      const totalPaid = member.contributions.reduce((sum, c) => sum + c.amountPaid, 0);

      const foundingMonth = new Date('2025-02-01');
      const now = new Date();
      const monthsSince = (now.getFullYear() - foundingMonth.getFullYear()) * 12 + (now.getMonth() - foundingMonth.getMonth()) + 1;
      const totalMonths = Math.max(0, monthsSince); // 0 before Feb 2025

      const calculatedTotalDue = totalMonths > 0
        ? (3000 * member.sharesCount) + (Math.max(0, totalMonths - 1) * 2000 * member.sharesCount)
        : 0;

      const dueAmount = Math.max(0, calculatedTotalDue - totalPaid);

      return {
        id: member.id,
        memberId: member.memberId,
        nameBangla: member.nameBangla,
        nameEnglish: member.nameEnglish,
        email: member.email,
        mobile: member.mobile,
        role: member.role,
        status: member.status,
        sharesCount: member.sharesCount,
        membershipStart: member.membershipStart,
        lastPaidMonth: lastPaid?.cycle?.cycleName || null,
        totalPaid,
        totalDue: calculatedTotalDue,
        dueAmount,
        nominees: member.nominees,
      };
    });

    return NextResponse.json({ success: true, data: membersWithLastPaid });
  } catch (error) {
    console.error('Get members error:', error);
    return NextResponse.json({ success: false, error: 'Failed to fetch members' }, { status: 500 });
  }
}

// POST - Create new member
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'SUPER_ADMIN')) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = createMemberSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
        { status: 400 }
      );
    }

    const {
      nameBangla,
      nameEnglish,
      fatherName,
      motherName,
      dateOfBirth,
      nidNumber,
      presentAddress,
      permanentAddress,
      profession,
      mobile,
      email,
      sharesCount,
      membershipStart,
      nominees,
    } = parsed.data;

    if (nominees && nominees.length > 0) {
      const totalNomineeShare = nominees.reduce((sum, nominee) => sum + nominee.sharePercentage, 0);
      if (Math.abs(totalNomineeShare - 100) > 0.0001) {
        return NextResponse.json(
          { success: false, error: 'Nominee share percentages must total 100%' },
          { status: 400 }
        );
      }
    }

    // Generate member ID
    const lastMember = await prisma.user.findFirst({
      orderBy: { memberId: 'desc' },
    });
    const nextNum = lastMember ? parseInt(lastMember.memberId.split('-')[1]) + 1 : 1;
    const memberId = `SYN-${String(nextNum).padStart(3, '0')}`;

    const defaultPassword = await bcrypt.hash('password123', 12);

    const member = await prisma.user.create({
      data: {
        memberId,
        nameBangla,
        nameEnglish,
        fatherName,
        motherName,
        dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : null,
        nidNumber: nidNumber ? encryptText(nidNumber) : null,
        presentAddress,
        permanentAddress,
        profession,
        mobile,
        email: email.toLowerCase(),
        passwordHash: defaultPassword,
        sharesCount,
        membershipStart: new Date(membershipStart || Date.now()),
        role: 'MEMBER',
        status: 'ACTIVE',
        nominees:
          nominees && nominees.length > 0
            ? {
              create: nominees.map((nominee) => ({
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
            }
            : undefined,
      },
      include: { nominees: true },
    });

    return NextResponse.json({ success: true, data: member });
  } catch (error) {
    console.error('Create member error:', error);
    return NextResponse.json({ success: false, error: 'Failed to create member' }, { status: 500 });
  }
}
