import { User as PrismaUser, Role, MemberStatus } from '@prisma/client';

export interface SessionUser {
  id: string;
  email: string | null;
  name: string;
  role: 'SUPER_ADMIN' | 'ADMIN' | 'FINANCE_ADMIN' | 'MEMBER';
  memberId?: string;
  status: MemberStatus;
  image?: string | null;
}

export interface LoginCredentials {
  identifier: string; // email for members, systemId for super admin
  password: string;
}

export interface AuthResult {
  success: boolean;
  user?: SessionUser;
  error?: string;
  requiresPasswordChange?: boolean;
}

export interface UserWithRelations extends PrismaUser {
  nominees?: {
    id: string;
    nomineeName: string;
    relationship: string;
    sharePercentage: number;
  }[];
}
