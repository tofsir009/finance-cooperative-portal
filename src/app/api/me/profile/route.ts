import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { z } from 'zod';
import { resolveActorUserId } from '@/lib/actor';

const updateProfileSchema = z.object({
    nameEnglish: z.string().min(2),
    nameBangla: z.string().min(1).max(100),
    email: z.string().email(),
    mobile: z.string().min(5),
});

export async function PATCH(request: NextRequest) {
    try {
        const session = await getServerSession(authOptions);
        if (!session) {
            return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
        }

        const body = await request.json();
        const parsed = updateProfileSchema.safeParse(body);
        if (!parsed.success) {
            return NextResponse.json(
                { success: false, error: parsed.error.issues[0]?.message ?? 'Invalid payload' },
                { status: 400 }
            );
        }

        const actorUserId = await resolveActorUserId(session.user);

        // Check if email or mobile is already used by another user to prevent constraint violation
        const existingWithSameEmail = await prisma.user.findFirst({
            where: { email: parsed.data.email, id: { not: actorUserId } }
        });
        if (existingWithSameEmail) {
            return NextResponse.json({ success: false, error: 'Email is already in use by another member' }, { status: 400 });
        }

        const existingWithSameMobile = await prisma.user.findFirst({
            where: { mobile: parsed.data.mobile, id: { not: actorUserId } }
        });
        if (existingWithSameMobile) {
            return NextResponse.json({ success: false, error: 'Mobile number is already in use by another member' }, { status: 400 });
        }

        const updatedUser = await prisma.user.update({
            where: { id: actorUserId },
            data: {
                nameEnglish: parsed.data.nameEnglish,
                nameBangla: parsed.data.nameBangla,
                email: parsed.data.email,
                mobile: parsed.data.mobile,
            },
            select: {
                id: true,
                nameEnglish: true,
                nameBangla: true,
                email: true,
                mobile: true,
            }
        });

        return NextResponse.json({ success: true, data: updatedUser });
    } catch (error) {
        console.error('Update profile error:', error);
        return NextResponse.json({ success: false, error: 'Failed to update profile' }, { status: 500 });
    }
}

export async function GET(request: NextRequest) {
    try {
        const session = await getServerSession(authOptions);
        if (!session) {
            return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
        }
        const actorUserId = await resolveActorUserId(session.user);
        const user = await prisma.user.findUnique({
            where: { id: actorUserId },
            select: {
                id: true,
                memberId: true,
                nameEnglish: true,
                nameBangla: true,
                email: true,
                mobile: true,
                role: true,
            },
        });
        if (!user) return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 });
        return NextResponse.json({ success: true, data: user });
    } catch (error) {
        console.error('Get profile error:', error);
        return NextResponse.json({ success: false, error: 'Failed to get profile' }, { status: 500 });
    }
}
