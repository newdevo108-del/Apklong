import type { User } from 'firebase/auth';

export const ADMIN_EMAIL = 'sk853649@gmail.com';

export function isAdminUser(user: User | null | undefined): boolean {
  if (!user || !user.email) return false;
  return user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase() && user.emailVerified;
}
