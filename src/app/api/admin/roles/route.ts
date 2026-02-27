import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { resolveAuditActorId } from '@/lib/actor';

// GET /api/admin/roles - list current role assignments
export async function GET(request: NextRequest) {
    try {
        const session = await getServerSession(authOptions);
        if (!session || session.user.role !== 'SUPER_ADMIN') {
            return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
        }

        const members = await prisma.user.findMany({
            where: { deletedAt: null },
            select: { id: true, memberId: true, nameEnglish: true, email: true, role: true, status: true },
            orderBy: { nameEnglish: 'asc' },
        });

        return NextResponse.json({ success: true, data: members });
    } catch (error) {
        return NextResponse.json({ success: false, error: 'Failed to fetch roles' }, { status: 500 });
    }
}

// POST /api/admin/roles - assign role to a member
export async function POST(request: NextRequest) {
    try {
        const session = await getServerSession(authOptions);
        if (!session || session.user.role !== 'SUPER_ADMIN') {
            return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
        }

        const { memberId, role, reason } = await request.json();

        if (!memberId || !role) {
            return NextResponse.json({ success: false, error: 'memberId and role are required' }, { status: 400 });
        }

        const validRoles = ['MEMBER', 'ADMIN', 'FINANCE_ADMIN'];
        if (!validRoles.includes(role)) {
            return NextResponse.json({ success: false, error: 'Invalid role' }, { status: 400 });
        }

        // Enforce role limits
        if (role === 'ADMIN') {
            const adminCount = await prisma.user.count({ where: { role: 'ADMIN', deletedAt: null } });
            if (adminCount >= 2) {
                return NextResponse.json({ success: false, error: 'Maximum 2 Admins allowed. Remove an existing Admin first.' }, { status: 400 });
            }
        }
        if (role === 'FINANCE_ADMIN') {
            const faCount = await prisma.user.count({ where: { role: 'FINANCE_ADMIN', deletedAt: null } });
            if (faCount >= 1) {
                return NextResponse.json({ success: false, error: 'Maximum 1 Finance Admin allowed. Remove existing Finance Admin first.' }, { status: 400 });
            }
        }

        const member = await prisma.user.findUnique({ where: { id: memberId } });
        if (!member) {
            return NextResponse.json({ success: false, error: 'Member not found' }, { status: 404 });
        }

        // Close prior role history entry if they had an elevated role
        if (member.role !== 'MEMBER') {
            await prisma.roleHistory.updateMany({
                where: { memberId, removedAt: null },
                data: { removedAt: new Date(), removedBy: 'Super Admin', removalReason: reason || 'Role changed' },
            });
        }

        await prisma.user.update({ where: { id: memberId }, data: { role: role as any } });

        // Log new role assignment if elevated
        if (role !== 'MEMBER') {
            await prisma.roleHistory.create({
                data: { memberId, role, assignedBy: 'Super Admin' },
            });
        }

        // Audit log
        const auditActorId = resolveAuditActorId(session.user);
        await prisma.auditLog.create({
            data: {
                actorType: 'super_admin',
                actorId: auditActorId,
                actorName: session.user.name || 'Super Admin',
                actorRole: 'SUPER_ADMIN',
                action: 'role_assigned',
                entityType: 'user',
                entityId: memberId,
                entityDescription: `${member.nameEnglish} → ${role}`,
                afterValue: JSON.stringify({ role }),
            },
        });

        return NextResponse.json({ success: true, data: { memberId, role } });
    } catch (error) {
        console.error('Role assignment error:', error);
        return NextResponse.json({ success: false, error: 'Failed to update role' }, { status: 500 });
    }
}
