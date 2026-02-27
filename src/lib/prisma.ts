import { PrismaClient } from '@prisma/client';

// Prefer POSTGRES_DATABASE_URL (Neon pooler) over DATABASE_URL (may be a local SQLite path)
const rawUrl = process.env.POSTGRES_DATABASE_URL ?? process.env.DATABASE_URL;

// For Neon serverless: add pgbouncer + connection_limit if not already present
function buildDatabaseUrl(url: string | undefined) {
  if (!url) return url;
  try {
    const u = new URL(url);
    if (!u.searchParams.has('connection_limit')) u.searchParams.set('connection_limit', '1');
    if (!u.searchParams.has('pool_timeout')) u.searchParams.set('pool_timeout', '20');
    if (u.hostname.includes('neon.tech') && !u.searchParams.has('pgbouncer')) {
      u.searchParams.set('pgbouncer', 'true');
    }
    return u.toString();
  } catch {
    return url;
  }
}

const databaseUrl = buildDatabaseUrl(rawUrl);

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasources: { db: { url: databaseUrl } },
    log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

export default prisma;
