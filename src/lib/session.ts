import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

export async function getSession() {
  return getServerSession(authOptions);
}

export async function getCurrentUser() {
  const session = await getSession();
  return session?.user;
}

export async function requireAuth() {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error('Unauthorized');
  }
  return user;
}

export async function requireRole(roles: string | string[]) {
  const user = await requireAuth();
  const allowedRoles = Array.isArray(roles) ? roles : [roles];
  
  if (!allowedRoles.includes(user.role)) {
    throw new Error('Forbidden');
  }
  return user;
}

export async function requireSuperAdmin() {
  return requireRole('SUPER_ADMIN');
}

export async function requireAdmin() {
  return requireRole(['SUPER_ADMIN', 'ADMIN']);
}

export async function requireFinanceAdmin() {
  return requireRole(['SUPER_ADMIN', 'FINANCE_ADMIN']);
}
