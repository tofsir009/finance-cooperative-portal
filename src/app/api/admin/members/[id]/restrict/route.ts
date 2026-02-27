import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { resolveAuditActorId } from '@/lib/actor';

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

        const { restrict, reason } = await request.json();
        const member = await prisma.user.findUnique({ where: { id } });
        if (!member) {
            return NextResponse.json({ success: false, error: 'Member not found' }, { status: 404 });
        }

        await prisma.user.update({
            where: { id },
            data: {
                status: restrict ? 'RESTRICTED' : 'ACTIVE',
                restrictionReason: restrict ? (reason || 'Restricted by Super Admin') : null,
                restrictedAt: restrict ? new Date() : null,
                restrictedBy: restrict ? session.user.id : null,
            },
        });

        const auditActorId = resolveAuditActorId(session.user);
        await prisma.auditLog.create({
            data: {
                actorType: 'super_admin',
                actorId: auditActorId,
                actorName: session.user.name || 'Super Admin',
                actorRole: 'SUPER_ADMIN',
                action: restrict ? 'member_restricted' : 'member_unrestricted',
                entityType: 'user',
                entityId: id,
                entityDescription: member.nameEnglish,
                afterValue: JSON.stringify({ status: restrict ? 'RESTRICTED' : 'ACTIVE', reason }),
            },
        });

        return NextResponse.json({ success: true, data: { restricted: restrict } });
    } catch (error) {
        console.error('Restrict member error:', error);
        return NextResponse.json({ success: false, error: 'Failed to update member status' }, { status: 500 });
    }
}
