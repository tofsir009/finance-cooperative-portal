import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { resolveAuditActorId } from '@/lib/actor';

export async function GET() {
    try {
        const setting = await prisma.fineSystemSetting.findFirst();
        return NextResponse.json({ success: true, data: { isEnabled: setting?.isEnabled ?? false } });
    } catch (error) {
        return NextResponse.json({ success: false, error: 'Failed to fetch fine settings' }, { status: 500 });
    }
}

export async function PUT(request: NextRequest) {
    try {
        const session = await getServerSession(authOptions);
        if (!session || session.user.role !== 'SUPER_ADMIN') {
            return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
        }

        const { isEnabled } = await request.json();
        const now = new Date();

        // Upsert fine system setting
        const existing = await prisma.fineSystemSetting.findFirst();
        if (existing) {
            await prisma.fineSystemSetting.update({
                where: { id: existing.id },
                data: {
                    isEnabled,
                    enabledAt: isEnabled ? now : existing.enabledAt,
                    disabledAt: !isEnabled ? now : existing.disabledAt,
                },
            });
        } else {
            await prisma.fineSystemSetting.create({
                data: { isEnabled, enabledAt: isEnabled ? now : null, disabledAt: !isEnabled ? now : null },
            });
        }

        const auditActorId = resolveAuditActorId(session.user);
        await prisma.auditLog.create({
            data: {
                actorType: 'super_admin',
                actorId: auditActorId,
                actorName: session.user.name || 'Super Admin',
                actorRole: 'SUPER_ADMIN',
                action: isEnabled ? 'fine_system_enabled' : 'fine_system_disabled',
                entityType: 'system_setting',
                entityDescription: 'Fine System Toggle',
                afterValue: JSON.stringify({ isEnabled }),
            },
        });

        return NextResponse.json({ success: true, data: { isEnabled } });
    } catch (error) {
        return NextResponse.json({ success: false, error: 'Failed to update fine settings' }, { status: 500 });
    }
}
