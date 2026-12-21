import type { Role } from '@prisma/client';

export type Permission =
  | 'view_documents'
  | 'upload_documents'
  | 'run_comparison'
  | 'view_pending_changes'
  | 'review_changes'
  | 'view_approved_changes'
  | 'view_alerts';

const rolePermissions: Record<Role, readonly Permission[]> = {
  DESIGNER: ['view_documents', 'upload_documents', 'run_comparison', 'view_pending_changes', 'view_approved_changes', 'view_alerts'],
  REVIEWER: ['view_documents', 'view_pending_changes', 'review_changes', 'view_approved_changes', 'view_alerts'],
  MARKETING: ['view_approved_changes', 'view_alerts'],
  SALES: ['view_approved_changes', 'view_alerts'],
};

export function permissionsFor(role: Role) {
  return rolePermissions[role];
}
