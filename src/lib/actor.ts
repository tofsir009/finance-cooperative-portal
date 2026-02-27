import bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import { prisma } from '@/lib/prisma';

const SUPER_ADMIN_ACTOR_SETTING_KEY = 'super_admin_actor_user_id';
const SUPER_ADMIN_ACTOR_MEMBER_ID = 'SYS-SA-ACTOR';

export type SessionUserLike = {
  id: string;
  role?: string;
  name?: string | null;
  email?: string | null;
};

export function normalizeRole(role: string | undefined | null): 'SUPER_ADMIN' | 'ADMIN' | 'FINANCE_ADMIN' | 'MEMBER' {
  const normalized = String(role ?? '')
    .trim()
    .toUpperCase()
    .replace('-', '_');
  if (normalized === 'SUPER_ADMIN') return 'SUPER_ADMIN';
  if (normalized === 'ADMIN') return 'ADMIN';
  if (normalized === 'FINANCE_ADMIN') return 'FINANCE_ADMIN';
  return 'MEMBER';
}

export function isSuperAdminSession(user: SessionUserLike) {
  return normalizeRole(user.role) === 'SUPER_ADMIN';
}

export function resolveAuditActorId(user: SessionUserLike) {
  return isSuperAdminSession(user) ? null : user.id;
}

async function ensureSuperAdminActorUser() {
  const existingByMemberId = await prisma.user.findFirst({
    where: { memberId: SUPER_ADMIN_ACTOR_MEMBER_ID },
    select: { id: true },
  });
  if (existingByMemberId) {
    return existingByMemberId.id;
  }

  const suffix = randomUUID().replace(/-/g, '').slice(0, 10);
  const passwordHash = await bcrypt.hash(randomUUID(), 10);

  const created = await prisma.user.create({
    data: {
      memberId: SUPER_ADMIN_ACTOR_MEMBER_ID,
      nameBangla: 'System Actor',
      nameEnglish: 'System Super Admin Actor',
      mobile: `SYS-SA-${suffix}`,
      email: `sys-sa-actor-${suffix}@local.invalid`,
      passwordHash,
      role: 'MEMBER',
      status: 'CANCELLED',
      sharesCount: 1,
      votingEligible: false,
      membershipStart: new Date(),
      deletedAt: new Date(),
      restrictionReason: 'Internal actor for super admin write operations',
    },
    select: { id: true },
  });

  return created.id;
}

export async function resolveActorUserId(user: SessionUserLike) {
  if (!isSuperAdminSession(user)) {
    return user.id;
  }

  try {
    const setting = await prisma.systemSetting.findUnique({
      where: { settingKey: SUPER_ADMIN_ACTOR_SETTING_KEY },
      select: { settingValue: true },
    });
    if (setting?.settingValue) {
      const existing = await prisma.user.findUnique({
        where: { id: setting.settingValue },
        select: { id: true },
      });
      if (existing) {
        return existing.id;
      }
    }

    const actorUserId = await ensureSuperAdminActorUser();

    await prisma.systemSetting.upsert({
      where: { settingKey: SUPER_ADMIN_ACTOR_SETTING_KEY },
      create: {
        settingKey: SUPER_ADMIN_ACTOR_SETTING_KEY,
        settingValue: actorUserId,
        settingType: 'STRING',
        description: 'Hidden users.id used for Super Admin writes that require user foreign keys',
      },
      update: {
        settingValue: actorUserId,
        settingType: 'STRING',
        description: 'Hidden users.id used for Super Admin writes that require user foreign keys',
      },
    });

    return actorUserId;
  } catch (err: any) {
    const fs = require('fs');
    fs.appendFileSync('error-log.txt', `[resolveActorUserId] Error: ${err.message}\n${err.stack}\n`);
    throw err;
  }
}
