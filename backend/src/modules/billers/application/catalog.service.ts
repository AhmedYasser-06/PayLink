import { Decimal } from 'decimal.js';
import { EntityManager } from 'typeorm';
import { calculateServiceFee } from '../../fees/application/fees';
import { BillerAdapterFactory } from '../infrastructure/biller-adapter.factory';

export class CatalogError extends Error {}

export class CatalogService {
  constructor(
    private readonly manager: EntityManager,
    private readonly factory: BillerAdapterFactory,
  ) {}

  // Active billers and services, with the inputs each service needs.
  list(): Promise<unknown[]> {
    return this.manager.query(`
      SELECT b.biller_id AS "billerId", b.name AS "billerName",
             s.service_id AS "serviceId", s.name AS "serviceName",
             s.service_type AS "serviceType",
             s.minimum_amount AS "minimumAmount",
             s.maximum_amount AS "maximumAmount",
             array_agg(f.field_name ORDER BY f.field_name)
               FILTER (WHERE f.is_required) AS "requiredFields"
      FROM billers b
      JOIN biller_services s ON s.biller_id = b.biller_id
      LEFT JOIN required_input_fields f ON f.service_id = s.service_id
      WHERE b.is_active AND s.is_active
      GROUP BY b.biller_id, s.service_id
      ORDER BY b.name, s.name`);
  }

  // The amount due, the fee and the total, shown before paying.
  async inquire(serviceId: string, inputs: Record<string, string>) {
    const [service] = await this.manager.query(
      `SELECT b.biller_id, b.adapter_key,
              array_agg(f.field_name) FILTER (WHERE f.is_required) AS required
       FROM biller_services s
       JOIN billers b ON b.biller_id = s.biller_id
       LEFT JOIN required_input_fields f ON f.service_id = s.service_id
       WHERE s.service_id = $1 AND b.is_active AND s.is_active
       GROUP BY b.biller_id, s.service_id`,
      [serviceId],
    );
    if (!service) {
      throw new CatalogError('Service not found or disabled');
    }
    const missing = (service.required ?? []).filter(
      (field: string) => !inputs[field]?.trim(),
    );
    if (missing.length > 0) {
      throw new CatalogError(`Missing input: ${missing.join(', ')}`);
    }

    const bill = await this.factory.create(service.adapter_key).inquire(inputs);
    if (!bill) {
      throw new CatalogError('This service has no bill: choose an amount');
    }
    const { fee, total } = await calculateServiceFee(this.manager, {
      serviceId,
      billerId: service.biller_id,
      amount: bill.amountDue as Decimal,
      at: new Date(),
    });
    return {
      billerId: service.biller_id as string,
      serviceId,
      amount: bill.amountDue.toFixed(2),
      fee: fee.toFixed(2),
      total: total.toFixed(2),
    };
  }
}
