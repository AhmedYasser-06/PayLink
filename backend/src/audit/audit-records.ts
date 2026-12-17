import { Controller, Get, Inject, Module, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { Decimal } from 'decimal.js';
import { DataSource, EntityManager } from 'typeorm';
import { ACCOUNTS_AUDIT, AccountsAuditPort } from '../accounts-wallet/accounts-audit.port';
import { AuthGuard, Roles } from '../accounts-wallet/auth.guard';
import type { AdminAudit } from '../modules/billers/application/biller-admin.service';
import { AUDIT, AuditPort } from '../modules/payments/application/payment-ports';

export interface NewAuditRecord {
  // Null when the system acts on its own.
  actorAccountId: string | null;
  action: string;
  targetType: string;
  targetReference: string;
  reason: string;
}

// FR-25: saved in the caller's transaction, so a money movement and its audit record commit together.
export async function insertAuditRecord(
  manager: EntityManager,
  r: NewAuditRecord,
): Promise<string> {
  const [row] = (await manager.query(
    `INSERT INTO audit_records
       (actor_account_id, actor_reference, action, target_type, target_reference, reason)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING audit_id`,
    [r.actorAccountId, r.actorAccountId ?? 'system', r.action, r.targetType, r.targetReference, r.reason],
  )) as { audit_id: string }[];
  return row.audit_id;
}

const accountsAudit: AccountsAuditPort = {
  record: (manager, r) =>
    insertAuditRecord(manager, {
      actorAccountId: r.actorAccountId,
      action: r.action,
      targetType: r.targetType,
      targetReference: r.targetId,
      reason: r.reason,
    }),
};

const paymentsAudit: AuditPort = {
  recordFeeIncome: (manager: EntityManager, paymentId: string, amount: Decimal) =>
    insertAuditRecord(manager, {
      actorAccountId: null,
      action: 'fee-income.recorded',
      targetType: 'payment',
      targetReference: paymentId,
      reason: `Service fee of ${amount.toFixed(2)} EGP earned`,
    }),
};

export const adminAudit: AdminAudit = async (manager, e) => {
  await insertAuditRecord(manager, {
    actorAccountId: e.actorId,
    action: e.action,
    targetType: 'biller',
    targetReference: e.targetId,
    reason: JSON.stringify(e.details),
  });
};

// Registered in AppModule, where AccountsService (for the login guard) is available.
@Controller('audit/records')
@UseGuards(AuthGuard)
@Roles('admin', 'support')
@ApiBearerAuth()
export class AuditRecordsController {
  constructor(@Inject(DataSource) private readonly dataSource: DataSource) {}

  // The saved audit log: money movements and admin actions, newest first.
  @Get()
  list(@Query('target') target?: string) {
    return this.dataSource.query(
      `SELECT * FROM audit_records WHERE $1::text IS NULL OR target_reference = $1
       ORDER BY occurred_at DESC LIMIT 200`,
      [target ?? null],
    );
  }
}

// The audit ports the other modules need, backed by the audit_records table.
@Module({
  providers: [
    { provide: ACCOUNTS_AUDIT, useValue: accountsAudit },
    { provide: AUDIT, useValue: paymentsAudit },
  ],
  exports: [ACCOUNTS_AUDIT, AUDIT],
})
export class AuditRecordsModule {}
