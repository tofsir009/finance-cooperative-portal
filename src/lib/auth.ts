import type { NextAuthOptions } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import { decode as defaultDecode, encode as defaultEncode } from 'next-auth/jwt';
import { importPKCS8, importSPKI, jwtVerify, SignJWT, type KeyLike } from 'jose';
import bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import { prisma } from './prisma';

const ACCESS_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const LOCK_WINDOW_MS = 30 * 60 * 1000; // 30 minutes
const MAX_FAILED_ATTEMPTS = 5;
const MAX_CONCURRENT_SESSIONS = 3;

const rs256PrivateKeyPem = process.env.AUTH_JWT_PRIVATE_KEY?.replace(/\\n/g, '\n');
const rs256PublicKeyPem = process.env.AUTH_JWT_PUBLIC_KEY?.replace(/\\n/g, '\n');
const useRs256Jwt = Boolean(rs256PrivateKeyPem && rs256PublicKeyPem);

let privateKeyPromise: Promise<KeyLike> | null = null;
let publicKeyPromise: Promise<KeyLike> | null = null;

type HeaderBag = Headers | Record<string, string | string[] | undefined> | undefined;
type AppRole = 'SUPER_ADMIN' | 'ADMIN' | 'FINANCE_ADMIN' | 'MEMBER';

function normalizeRole(role: unknown): AppRole {
  const normalized = String(role ?? '')
    .trim()
    .toUpperCase()
    .replace('-', '_');
  if (normalized === 'SUPER_ADMIN') return 'SUPER_ADMIN';
  if (normalized === 'ADMIN') return 'ADMIN';
  if (normalized === 'FINANCE_ADMIN') return 'FINANCE_ADMIN';
  return 'MEMBER';
}

function readHeader(headers: HeaderBag, name: string): string | null {
  if (!headers) return null;

  if (typeof (headers as Headers).get === 'function') {
    return (headers as Headers).get(name);
  }

  const record = headers as Record<string, string | string[] | undefined>;
  const key = Object.keys(record).find((k) => k.toLowerCase() === name.toLowerCase());
  if (!key) return null;

  const value = record[key];
  if (Array.isArray(value)) return value[0] ?? null;
  return typeof value === 'string' ? value : null;
}

function getClientMeta(req: unknown): { ipAddress: string | null; userAgent: string | null } {
  const headers = (req as { headers?: HeaderBag })?.headers;
  const forwardedFor = readHeader(headers, 'x-forwarded-for');
  const ipAddress = forwardedFor ? forwardedFor.split(',')[0]!.trim() : readHeader(headers, 'x-real-ip');
  const userAgent = readHeader(headers, 'user-agent');

  return {
    ipAddress: ipAddress || null,
    userAgent: userAgent || null,
  };
}

async function resolveRoleClaims(params: {
  id?: string;
  email?: string;
  role?: unknown;
  memberId?: string;
  status?: string;
  mustResetPassword?: boolean;
}): Promise<{
  role: AppRole;
  memberId?: string;
  status: string;
  mustResetPassword: boolean;
}> {
  const normalizedRole = normalizeRole(params.role);
  if (normalizedRole !== 'MEMBER') {
    return {
      role: normalizedRole,
      memberId: params.memberId,
      status: params.status ?? 'ACTIVE',
      mustResetPassword: params.mustResetPassword ?? false,
    };
  }

  const email = params.email?.toUpperCase() ?? '';
  if (email.startsWith('SYNERZY-')) {
    return {
      role: 'SUPER_ADMIN',
      memberId: undefined,
      status: 'ACTIVE',
      mustResetPassword: false,
    };
  }

  if (!params.id) {
    return {
      role: 'MEMBER',
      memberId: params.memberId,
      status: params.status ?? 'ACTIVE',
      mustResetPassword: params.mustResetPassword ?? false,
    };
  }

  const superAdmin = await prisma.superAdmin.findUnique({
    where: { id: params.id },
    select: { id: true },
  });
  if (superAdmin) {
    return {
      role: 'SUPER_ADMIN',
      memberId: undefined,
      status: 'ACTIVE',
      mustResetPassword: false,
    };
  }

  const user = await prisma.user.findUnique({
    where: { id: params.id },
    select: {
      role: true,
      memberId: true,
      status: true,
      mustResetPassword: true,
    },
  });

  if (!user) {
    return {
      role: 'MEMBER',
      memberId: params.memberId,
      status: params.status ?? 'ACTIVE',
      mustResetPassword: params.mustResetPassword ?? false,
    };
  }

  return {
    role: normalizeRole(user.role),
    memberId: user.memberId,
    status: user.status,
    mustResetPassword: user.mustResetPassword,
  };
}

async function getConsecutiveFailedAttempts(params: {
  actorType: 'super_admin' | 'user';
  actorId: string;
}) {
  const since = new Date(Date.now() - LOCK_WINDOW_MS);
  const latestSuccess = await prisma.loginHistory.findFirst({
    where: {
      actorType: params.actorType,
      actorId: params.actorId,
      status: 'SUCCESS',
      attemptedAt: { gte: since },
    },
    orderBy: { attemptedAt: 'desc' },
    select: { attemptedAt: true },
  });

  const lockStart = latestSuccess?.attemptedAt && latestSuccess.attemptedAt > since
    ? latestSuccess.attemptedAt
    : since;

  return prisma.loginHistory.count({
    where: {
      actorType: params.actorType,
      actorId: params.actorId,
      status: 'FAILED',
      attemptedAt: {
        gte: lockStart,
      },
    },
  });
}

async function trackLoginAttempt(params: {
  actorType: 'super_admin' | 'user';
  actorId?: string | null;
  status: 'SUCCESS' | 'FAILED';
  failureReason?: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}) {
  await prisma.loginHistory.create({
    data: {
      actorType: params.actorType,
      actorId: params.actorId ?? null,
      status: params.status,
      failureReason: params.failureReason ?? null,
      ipAddress: params.ipAddress ?? null,
      userAgent: params.userAgent ?? null,
    },
  });
}

async function createAuthSession(params: {
  actorType: 'SUPER_ADMIN' | 'USER';
  userId?: string;
  superAdminId?: string;
}) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  const jti = randomUUID();

  const where =
    params.actorType === 'SUPER_ADMIN'
      ? {
        actorType: 'SUPER_ADMIN',
        superAdminId: params.superAdminId,
        revokedAt: null,
        expiresAt: { gt: now },
      }
      : {
        actorType: 'USER',
        userId: params.userId,
        revokedAt: null,
        expiresAt: { gt: now },
      };

  const activeSessions = await prisma.authSession.findMany({
    where,
    orderBy: { createdAt: 'asc' },
  });

  const overflowCount = Math.max(0, activeSessions.length - (MAX_CONCURRENT_SESSIONS - 1));
  if (overflowCount > 0) {
    const sessionsToRevoke = activeSessions.slice(0, overflowCount).map((session) => session.id);
    await prisma.authSession.updateMany({
      where: { id: { in: sessionsToRevoke } },
      data: { revokedAt: now },
    });
  }

  await prisma.authSession.create({
    data: {
      jti,
      actorType: params.actorType,
      userId: params.userId,
      superAdminId: params.superAdminId,
      expiresAt,
      lastUsedAt: now,
    },
  });

  return { jti, expiresAt };
}

async function getPrivateKey() {
  if (!rs256PrivateKeyPem) {
    throw new Error('AUTH_JWT_PRIVATE_KEY is required for RS256');
  }
  if (!privateKeyPromise) {
    privateKeyPromise = importPKCS8(rs256PrivateKeyPem, 'RS256');
  }
  return privateKeyPromise;
}

async function getPublicKey() {
  if (!rs256PublicKeyPem) {
    throw new Error('AUTH_JWT_PUBLIC_KEY is required for RS256');
  }
  if (!publicKeyPromise) {
    publicKeyPromise = importSPKI(rs256PublicKeyPem, 'RS256');
  }
  return publicKeyPromise;
}

// Extend the session type
declare module 'next-auth' {
  interface User {
    id: string;
    email: string;
    name: string;
    role: 'SUPER_ADMIN' | 'ADMIN' | 'FINANCE_ADMIN' | 'MEMBER';
    memberId?: string;
    status: string;
    mustResetPassword?: boolean;
  }

  interface Session {
    user: {
      id: string;
      email: string;
      name: string;
      role: 'SUPER_ADMIN' | 'ADMIN' | 'FINANCE_ADMIN' | 'MEMBER';
      memberId?: string;
      status: string;
      mustResetPassword?: boolean;
    };
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id?: string;
    role?: 'SUPER_ADMIN' | 'ADMIN' | 'FINANCE_ADMIN' | 'MEMBER';
    memberId?: string;
    status?: string;
    mustResetPassword?: boolean;
    jti?: string;
    sessionId?: string;
    accessExpiresAt?: number;
    sessionExpiresAt?: number;
  }
}

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      id: 'super-admin',
      name: 'Super Admin',
      credentials: {
        systemId: { label: 'System ID', type: 'text' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials, req) {
        if (!credentials?.systemId || !credentials?.password) {
          return null;
        }

        const meta = getClientMeta(req);
        const superAdmin = await prisma.superAdmin.findUnique({
          where: { systemId: credentials.systemId.toUpperCase() },
        });

        if (!superAdmin) {
          return null;
        }

        const failedAttempts = await getConsecutiveFailedAttempts({
          actorType: 'super_admin',
          actorId: superAdmin.id,
        });
        if (failedAttempts >= MAX_FAILED_ATTEMPTS) {
          throw new Error('Account is locked for 30 minutes due to multiple failed login attempts.');
        }

        const isValid = await bcrypt.compare(credentials.password, superAdmin.passwordHash);
        if (!isValid) {
          await trackLoginAttempt({
            actorType: 'super_admin',
            actorId: superAdmin.id,
            status: 'FAILED',
            failureReason: 'Invalid password',
            ...meta,
          });
          return null;
        }

        await prisma.superAdmin.update({
          where: { id: superAdmin.id },
          data: { lastLoginAt: new Date() },
        });
        await trackLoginAttempt({
          actorType: 'super_admin',
          actorId: superAdmin.id,
          status: 'SUCCESS',
          ...meta,
        });

        return {
          id: superAdmin.id,
          email: superAdmin.systemId,
          name: superAdmin.name,
          role: 'SUPER_ADMIN' as AppRole,
          status: 'ACTIVE',
          mustResetPassword: false,
        };
      },
    }),
    CredentialsProvider({
      id: 'member',
      name: 'Member',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials, req) {
        if (!credentials?.email || !credentials?.password) {
          return null;
        }

        const meta = getClientMeta(req);
        const user = await prisma.user.findUnique({
          where: { email: credentials.email.toLowerCase() },
        });

        if (!user) {
          return null;
        }

        const failedAttempts = await getConsecutiveFailedAttempts({
          actorType: 'user',
          actorId: user.id,
        });
        if (failedAttempts >= MAX_FAILED_ATTEMPTS) {
          throw new Error('Account is locked for 30 minutes due to multiple failed login attempts.');
        }

        if (user.status === 'RESTRICTED') {
          throw new Error('Your portal access has been temporarily suspended. Please contact the management committee.');
        }

        let isValid = false;
        let authenticatedUsingTempPassword = false;
        if (user.tempPasswordHash && user.tempPasswordExpiresAt && new Date() < user.tempPasswordExpiresAt) {
          isValid = await bcrypt.compare(credentials.password, user.tempPasswordHash);
          authenticatedUsingTempPassword = isValid;
        }

        if (!isValid) {
          isValid = await bcrypt.compare(credentials.password, user.passwordHash);
        }

        if (!isValid) {
          await trackLoginAttempt({
            actorType: 'user',
            actorId: user.id,
            status: 'FAILED',
            failureReason: 'Invalid password',
            ...meta,
          });
          return null;
        }

        const updatedUser = await prisma.user.update({
          where: { id: user.id },
          data: {
            lastLoginAt: new Date(),
            tempPasswordHash: authenticatedUsingTempPassword ? null : undefined,
            tempPasswordExpiresAt: authenticatedUsingTempPassword ? null : undefined,
            mustResetPassword: authenticatedUsingTempPassword ? true : user.mustResetPassword,
          },
        });

        await trackLoginAttempt({
          actorType: 'user',
          actorId: user.id,
          status: 'SUCCESS',
          ...meta,
        });

        return {
          id: updatedUser.id,
          email: updatedUser.email,
          name: updatedUser.nameEnglish,
          role: normalizeRole(updatedUser.role),
          memberId: updatedUser.memberId,
          status: updatedUser.status,
          mustResetPassword: updatedUser.mustResetPassword,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        const claims = await resolveRoleClaims({
          id: user.id,
          email: user.email,
          role: user.role,
          memberId: user.memberId,
          status: user.status,
          mustResetPassword: user.mustResetPassword,
        });
        token.id = user.id;
        token.role = claims.role;
        token.memberId = claims.memberId;
        token.status = claims.status;
        token.mustResetPassword = claims.mustResetPassword;

        const authSession =
          claims.role === 'SUPER_ADMIN'
            ? await createAuthSession({
              actorType: 'SUPER_ADMIN',
              superAdminId: user.id,
            })
            : await createAuthSession({
              actorType: 'USER',
              userId: user.id,
            });
        token.sessionId = authSession.jti; // Use sessionId to prevent NextAuth overwriting JTI
        token.accessExpiresAt = Date.now() + ACCESS_TOKEN_TTL_MS;
        token.sessionExpiresAt = authSession.expiresAt.getTime();

        return token;
      } else if (token.sessionId) {
        const authSession = await prisma.authSession.findUnique({
          where: { jti: token.sessionId as string },
        });

        if (!authSession || authSession.revokedAt || authSession.expiresAt <= new Date()) {
          return {};
        }

        await prisma.authSession.update({
          where: { jti: token.sessionId as string },
          data: { lastUsedAt: new Date() },
        });

        if (!token.accessExpiresAt || Date.now() > token.accessExpiresAt) {
          token.accessExpiresAt = Date.now() + ACCESS_TOKEN_TTL_MS;
        }
        const claims = await resolveRoleClaims({
          id: token.id as string,
          role: token.role as string,
          memberId: token.memberId as string,
          status: token.status as string,
          mustResetPassword: token.mustResetPassword as boolean,
        });
        token.role = claims.role;
        token.memberId = claims.memberId;
        token.status = claims.status;
        token.mustResetPassword = claims.mustResetPassword;
        token.sessionExpiresAt = authSession.expiresAt.getTime();
      }
      return token;
    },
    async session({ session, token }) {
      if (token?.id) {
        session.user.id = token.id as string;
        session.user.role = normalizeRole(token.role);
        session.user.memberId = token.memberId as string | undefined;
        session.user.status = token.status as string ?? 'ACTIVE';
        session.user.mustResetPassword = token.mustResetPassword as boolean ?? false;
      }
      return session;
    },
  },
  events: {
    async signOut({ token }) {
      if (!token?.sessionId) return;
      await prisma.authSession.updateMany({
        where: { jti: token.sessionId as string, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    },
  },
  pages: {
    signIn: '/login',
    error: '/login',
  },
  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60, // 30 days
  },
  secret: process.env.NEXTAUTH_SECRET,
};
