import { Decimal } from 'decimal.js';
import { EntityManager } from 'typeorm';

export class BillerAdminError extends Error {}

export const SERVICE_TYPES = [
  'ELECTRICITY',
  'WATER',
  'MOBILE_TOP_UP',
  'INTERNET',
] as const;

// Who did what, for the audit log (FR-25). The module wires it to Person 4's audit.
export type AdminAudit = (
  manager: EntityManager,
  entry: {
    actorId: string;
    action: string;
    targetId: string;
    details: Record<string, unknown>;
  },
) => Promise<void>;

export interface NewService {
  name: string;
  serviceType: string;
  minimumAmount: string;
  maximumAmount: string;
  requiredFields: string[];
}

export class BillerAdminService {
  constructor(
    private readonly manager: EntityManager,
    private readonly isKnownAdapter: (adapterKey: string) => boolean,
    private readonly audit: AdminAudit,
  ) {}

  async createBiller(actorId: string, input: { name: string; adapterKey: string }) {
    const name = cleanName(input.name);
    if (!this.isKnownAdapter(input.adapterKey)) {
      throw new BillerAdminError(`No adapter exists for: ${input.adapterKey}`);
    }
    return this.manager.transaction(async (tx) => {
      const [row] = await this.mapDuplicate(() =>
        tx.query(
          `INSERT INTO billers (name, adapter_key) VALUES ($1, $2) RETURNING biller_id AS "billerId"`,
          [name, input.adapterKey],
        ),
      );
      await this.audit(tx, {
        actorId,
        action: 'BILLER_CREATED',
        targetId: row.billerId,
        details: { name, adapterKey: input.adapterKey },
      });
      return { billerId: row.billerId as string };
    });
  }

  // Only the name can change: the adapter key is what payments in flight use.
  async renameBiller(actorId: string, billerId: string, name: string) {
    const clean = cleanName(name);
    await this.manager.transaction(async (tx) => {
      const rows = await this.mapDuplicate(() =>
        tx.query(`UPDATE billers SET name = $2 WHERE biller_id = $1 RETURNING biller_id`, [billerId, clean]),
      );
      this.mustExist(rows, 'Biller');
      await this.audit(tx, {
        actorId,
        action: 'BILLER_RENAMED',
        targetId: billerId,
        details: { name: clean },
      });
    });
  }

  // Disabling hides the biller from customers. Payments already sent still
  // find their adapter, so Unknown payments can be resolved.
  async setBillerActive(actorId: string, billerId: string, active: boolean) {
    await this.manager.transaction(async (tx) => {
      const rows = await tx.query(
        `UPDATE billers SET is_active = $2 WHERE biller_id = $1 RETURNING biller_id`,
        [billerId, active],
      );
      this.mustExist(rows, 'Biller');
      await this.audit(tx, {
        actorId,
        action: active ? 'BILLER_ENABLED' : 'BILLER_DISABLED',
        targetId: billerId,
        details: {},
      });
    });
  }

  async createService(actorId: string, billerId: string, input: NewService) {
    const checked = validateService(input);
    return this.manager.transaction(async (tx) => {
      const biller = await tx.query(`SELECT 1 FROM billers WHERE biller_id = $1`, [billerId]);
      this.mustExist(biller, 'Biller');
      const [row] = await tx.query(
        `INSERT INTO biller_services
           (biller_id, name, service_type, minimum_amount, maximum_amount)
         VALUES ($1, $2, $3, $4, $5) RETURNING service_id AS "serviceId"`,
        [billerId, checked.name, checked.serviceType, checked.minimumAmount, checked.maximumAmount],
      );
      await this.replaceFields(tx, row.serviceId, checked.requiredFields);
      await this.audit(tx, {
        actorId,
        action: 'SERVICE_CREATED',
        targetId: row.serviceId,
        details: { billerId, ...checked },
      });
      return { serviceId: row.serviceId as string };
    });
  }

  async updateService(actorId: string, serviceId: string, input: NewService) {
    const checked = validateService(input);
    await this.manager.transaction(async (tx) => {
      const rows = await tx.query(
        `UPDATE biller_services
         SET name = $2, service_type = $3, minimum_amount = $4, maximum_amount = $5
         WHERE service_id = $1 RETURNING service_id`,
        [serviceId, checked.name, checked.serviceType, checked.minimumAmount, checked.maximumAmount],
      );
      this.mustExist(rows, 'Service');
      await this.replaceFields(tx, serviceId, checked.requiredFields);
      await this.audit(tx, {
        actorId,
        action: 'SERVICE_UPDATED',
        targetId: serviceId,
        details: { ...checked },
      });
    });
  }

  async setServiceActive(actorId: string, serviceId: string, active: boolean) {
    await this.manager.transaction(async (tx) => {
      const rows = await tx.query(
        `UPDATE biller_services SET is_active = $2 WHERE service_id = $1 RETURNING service_id`,
        [serviceId, active],
      );
      this.mustExist(rows, 'Service');
      await this.audit(tx, {
        actorId,
        action: active ? 'SERVICE_ENABLED' : 'SERVICE_DISABLED',
        targetId: serviceId,
        details: {},
      });
    });
  }

  // Admin view: includes disabled billers and services.
  listAll(): Promise<unknown[]> {
    return this.manager.query(`
      SELECT b.biller_id AS "billerId", b.name AS "billerName", b.is_active AS "billerActive",
             b.adapter_key AS "adapterKey",
             s.service_id AS "serviceId", s.name AS "serviceName",
             s.is_active AS "serviceActive"
      FROM billers b LEFT JOIN biller_services s ON s.biller_id = b.biller_id
      ORDER BY b.name, s.name`);
  }

  private async replaceFields(tx: EntityManager, serviceId: string, fields: string[]) {
    await tx.query(`DELETE FROM required_input_fields WHERE service_id = $1`, [serviceId]);
    for (const field of fields) {
      await tx.query(
        `INSERT INTO required_input_fields (service_id, field_name) VALUES ($1, $2)`,
        [serviceId, field],
      );
    }
  }

  private async mapDuplicate<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      // 23505 = unique violation (adapter key or name already used).
      if ((error as { code?: string }).code === '23505') {
        throw new BillerAdminError('A biller with this adapter key already exists');
      }
      throw error;
    }
  }

  private mustExist(rows: unknown[], what: string): void {
    if (!rows || rows.length === 0) {
      throw new BillerAdminError(`${what} not found`);
    }
  }
}

function cleanName(name: unknown): string {
  if (typeof name !== 'string' || name.trim() === '') {
    throw new BillerAdminError('name is required');
  }
  return name.trim();
}

function validateService(input: NewService) {
  const name = cleanName(input.name);
  if (!(SERVICE_TYPES as readonly string[]).includes(input.serviceType)) {
    throw new BillerAdminError(`serviceType must be one of: ${SERVICE_TYPES.join(', ')}`);
  }
  let min: Decimal;
  let max: Decimal;
  try {
    min = new Decimal(input.minimumAmount);
    max = new Decimal(input.maximumAmount);
  } catch {
    throw new BillerAdminError('Amounts must be numbers written as text');
  }
  if (!min.isFinite() || !max.isFinite() || min.lte(0)) {
    throw new BillerAdminError('minimumAmount must be above zero');
  }
  if (max.lt(min)) {
    throw new BillerAdminError('maximumAmount must not be below minimumAmount');
  }
  const fields = (input.requiredFields ?? []).map((f) => String(f).trim());
  if (fields.some((f) => f === '') || new Set(fields).size !== fields.length) {
    throw new BillerAdminError('requiredFields must be unique, non-empty names');
  }
  return {
    name,
    serviceType: input.serviceType,
    minimumAmount: min.toFixed(2),
    maximumAmount: max.toFixed(2),
    requiredFields: fields,
  };
}
