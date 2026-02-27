import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import bcrypt from 'bcrypt';
import { resolveAuditActorId } from '@/lib/actor';

function generateTempPassword(length = 10): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
    return Array.from({ length }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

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

        const member = await prisma.user.findUnique({ where: { id } });
        if (!member) {
            return NextResponse.json({ success: false, error: 'Member not found' }, { status: 404 });
        }

        const tempPassword = generateTempPassword();
        const tempPasswordHash = await bcrypt.hash(tempPassword, 12);
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

        await prisma.user.update({
            where: { id },
            data: {
                tempPasswordHash,
                tempPasswordExpiresAt: expiresAt,
                mustResetPassword: false,
            },
        });

        const auditActorId = resolveAuditActorId(session.user);
        await prisma.auditLog.create({
            data: {
                actorType: 'super_admin',
                actorId: auditActorId,
                actorName: session.user.name || 'Super Admin',
                actorRole: 'SUPER_ADMIN',
                action: 'temp_password_generated',
                entityType: 'user',
                entityId: id,
                entityDescription: member.nameEnglish,
            },
        });

        return NextResponse.json({ success: true, data: { tempPassword, expiresAt } });
    } catch (error) {
        console.error('Temp password error:', error);
        return NextResponse.json({ success: false, error: 'Failed to generate temp password' }, { status: 500 });
    }
}
