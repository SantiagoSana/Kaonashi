// KAONASHI RBAC AUTHORIZATION CHOKE POINT (§9.6)
import { StaffRole } from '../types';
import { globalAuditLogger } from '../audit-logger';

export interface AuthContext {
  userId: string;
  role: StaffRole;
  branchIds?: string[];
  customerId?: string;
  ipHash?: string;
}

export type Permission =
  | 'menu:read'
  | 'menu:create'
  | 'menu:edit_price'
  | 'menu:toggle_86'
  | 'menu:delete'
  | 'inventory:read'
  | 'inventory:adjust'
  | 'orders:read'
  | 'orders:read_all'
  // The customer's note may carry allergies (health data): kitchen, till, deliveries and administration only.
  | 'orders:notes'
  | 'orders:manage'
  | 'orders:accept_reject'
  | 'orders:cancel_refund'
  | 'kds:full'
  | 'reservations:read'
  | 'reservations:manage'
  | 'promotions:read'
  | 'promotions:manage'
  | 'promotions:approve'
  | 'campaigns:read'
  | 'campaigns:manage'
  | 'qr:generate'
  | 'qr:edit'
  | 'qr:revoke'
  | 'coupons:validate_in_person'
  | 'coupons:manage'
  | 'distribution:log'
  | 'costs:manage'
  | 'logistics:manage'
  | 'data_hub:import_all'
  | 'data_hub:import_sales'
  | 'data_hub:export_all'
  | 'data_hub:export_metrics'
  | 'users:manage'
  | 'audit:read'
  | 'audit:verify'
  | 'analytics:sales'
  | 'analytics:btl'
  | 'analytics:customers'
  | 'analytics:inventory'
  | 'leads:read'
  | 'deliveries:manage'
  | 'orders:create_manual'
  | 'payments:confirm'
  | 'kitchen:toggle'
  | 'settings:manage'
  | 'cash:manage'
  | 'invoices:manage'
  | 'demo:reset'
  // Phase 5: staff, shifts and attendance. Sensitive employee data (ids, pay, social security, bank) is admin only.
  | 'staff:read'
  | 'staff:manage'
  | 'staff:sensitive'
  | 'shifts:manage'
  | 'attendance:manage'
  | 'labor:params'
  // Phase 6: payroll. Salaries are sensitive: only the admin role prepares, approves and pays.
  | 'payroll:manage'
  | 'payroll:approve';

export const ROLE_PERMISSIONS: Record<StaffRole, Permission[]> = {
  sysmaster: [
    'menu:read',
    'menu:create',
    'menu:edit_price',
    'menu:toggle_86',
    'menu:delete',
    'inventory:read',
    'inventory:adjust',
    'orders:read',
    'orders:read_all',
    'orders:notes',
    'orders:manage',
    'orders:accept_reject',
    'orders:cancel_refund',
    'kds:full',
    'reservations:read',
    'reservations:manage',
    'promotions:read',
    'promotions:manage',
    'promotions:approve',
    'campaigns:read',
    'campaigns:manage',
    'qr:generate',
    'qr:edit',
    'qr:revoke',
    'coupons:validate_in_person',
    'coupons:manage',
    'distribution:log',
    'costs:manage',
    'logistics:manage',
    'data_hub:import_all',
    'data_hub:import_sales',
    'data_hub:export_all',
    'data_hub:export_metrics',
    'users:manage',
    'audit:read',
    'audit:verify',
    'analytics:sales',
    'analytics:btl',
    'analytics:customers',
    'analytics:inventory',
    'leads:read',
    'deliveries:manage',
    'orders:create_manual',
    'payments:confirm',
    'kitchen:toggle',
    'settings:manage',
    'cash:manage',
    'invoices:manage',
    'demo:reset',
    'staff:read',
    'staff:manage',
    'staff:sensitive',
    'shifts:manage',
    'attendance:manage',
    'labor:params',
    'payroll:manage',
    'payroll:approve',
  ],
  kitchen_manager: [
    'menu:read',
    'menu:toggle_86',
    'inventory:read',
    'inventory:adjust',
    'orders:read',
    'orders:notes',
    'kds:full',
    'kitchen:toggle',
    'reservations:read',
    'analytics:inventory',
    'staff:read',
    'shifts:manage',
  ],
  marketing_manager: [
    'menu:read',
    'orders:read',
    'promotions:read',
    'promotions:manage',
    'campaigns:read',
    'campaigns:manage',
    'qr:generate',
    'qr:edit',
    'qr:revoke',
    'coupons:manage',
    'distribution:log',
    'costs:manage',
    'data_hub:export_metrics',
    'analytics:btl',
    'analytics:customers',
    'leads:read',
  ],
  ops_subadmin: [
    'menu:read',
    'menu:create',
    'menu:toggle_86',
    'inventory:read',
    'inventory:adjust',
    'orders:read',
    'orders:read_all',
    'orders:notes',
    'orders:manage',
    'orders:accept_reject',
    'orders:cancel_refund',
    'reservations:read',
    'reservations:manage',
    'promotions:read',
    'campaigns:read',
    'logistics:manage',
    'data_hub:import_sales',
    'analytics:sales',
    'analytics:inventory',
    'deliveries:manage',
    'orders:create_manual',
    'payments:confirm',
    'kitchen:toggle',
    'settings:manage',
    'cash:manage',
    'invoices:manage',
    'staff:read',
    'staff:manage',
    'shifts:manage',
    'attendance:manage',
  ],
  reception: [
    'menu:read',
    'orders:read',
    'orders:notes',
    'orders:accept_reject',
    'reservations:read',
    'reservations:manage',
    'coupons:validate_in_person',
    'deliveries:manage',
    'orders:create_manual',
    'payments:confirm',
    'cash:manage',
    'invoices:manage',
  ],
  customer: ['menu:read'],
};

/**
 * Single choke point for authorization. Denies by default.
 */
export function authorize(
  ctx: AuthContext,
  permission: Permission,
  resource?: { ownerId?: string; branchId?: string }
): { authorized: boolean; reason?: string } {
  if (!ctx || !ctx.role) {
    globalAuditLogger.log({
      actor: ctx?.userId || 'anonymous',
      role: 'customer',
      action: 'access.denied',
      resource: permission,
      outcome: 'denied',
      details: { reason: 'No auth context' },
    });
    return { authorized: false, reason: 'UNAUTHENTICATED' };
  }

  const allowedPermissions = ROLE_PERMISSIONS[ctx.role] || [];
  const hasPermission = allowedPermissions.includes(permission);

  if (!hasPermission) {
    globalAuditLogger.log({
      actor: ctx.userId,
      role: ctx.role,
      action: 'access.denied',
      resource: permission,
      outcome: 'denied',
      details: { reason: `Role ${ctx.role} lacks permission ${permission}` },
      ipHash: ctx.ipHash,
    });
    return { authorized: false, reason: 'FORBIDDEN' };
  }

  // Branch isolation check: if staff user has assigned branchIds, ensure resource matches
  if (ctx.branchIds && ctx.branchIds.length > 0 && resource?.branchId) {
    if (!ctx.branchIds.includes(resource.branchId)) {
      globalAuditLogger.log({
        actor: ctx.userId,
        role: ctx.role,
        action: 'access.denied',
        resource: `${permission}:${resource.branchId}`,
        outcome: 'denied',
        details: { reason: 'Branch scope violation' },
        ipHash: ctx.ipHash,
      });
      return { authorized: false, reason: 'BRANCH_SCOPE_FORBIDDEN' };
    }
  }

  return { authorized: true };
}
