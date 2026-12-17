import { createHash } from 'node:crypto';
import { Decimal } from 'decimal.js';
import { EntityManager } from 'typeorm';
import type { BillerResponse } from '../payments/application/payment-ports';
import { compare } from './compare';
import { parseSettlementCsv } from './settlement-csv';

export interface SettlementUpload {
  billerId: string;
  businessDate: string;
  fileName: string;
  content: string;
}

export class ReconciliationService {
  constructor(private readonly manager: EntityManager) {}

  // Saves the file. duplicate is true when it was already received.
  save(upload: SettlementUpload): Promise<{ rows: number; duplicate: boolean }> {
    const entries = parseSettlementCsv(upload.content);
    const hash = createHash('sha256').update(upload.content).digest('hex');
    return this.manager.transaction(async (manager) => {
      const [file] = await manager.query(
        `INSERT INTO settlement_files (biller_id, file_name, business_date, content_hash)
         VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING RETURNING settlement_id`,
        [upload.billerId, upload.fileName, upload.businessDate, hash],
      );
      if (!file) {
        return { rows: entries.length, duplicate: true };
      }
      for (const [index, entry] of entries.entries()) {
        await manager.query(
          `INSERT INTO settlement_entries
             (settlement_id, line_no, payment_reference, biller_reference, amount)
           VALUES ($1, $2, $3, $4, $5)`,
          [file.settlement_id, index + 2, entry.paymentReference,
            entry.billerReference, entry.amount.toFixed(2)],
        );
      }
      return { rows: entries.length, duplicate: false };
    });
  }

  // Writes a report for every file of this name that has none yet.
  async reconcile(billerId: string, fileName: string): Promise<{ differences: number }> {
    const files = await this.manager.query(
      `SELECT f.settlement_id FROM settlement_files f
       LEFT JOIN reconciliation_reports r USING (settlement_id)
       WHERE f.biller_id = $1 AND f.file_name = $2 AND r.report_id IS NULL`,
      [billerId, fileName],
    );
    let total = 0;
    for (const { settlement_id } of files) {
      total += await this.report(settlement_id);
    }
    return { differences: total };
  }

  private report(settlementId: string): Promise<number> {
    return this.manager.transaction(async (manager) => {
      const entries = await manager.query(
        `SELECT payment_reference, biller_reference, amount
         FROM settlement_entries WHERE settlement_id = $1 ORDER BY line_no`,
        [settlementId],
      );
      const payments = await manager.query(
        `SELECT p.payment_id, p.reference, p.status, p.amount,
                (p.sent_at AT TIME ZONE 'Africa/Cairo')::date = f.business_date AS in_period
         FROM settlement_files f
         JOIN payments p ON p.biller_id = f.biller_id
         WHERE f.settlement_id = $1
           AND ((p.sent_at AT TIME ZONE 'Africa/Cairo')::date = f.business_date
             OR p.reference IN (SELECT payment_reference FROM settlement_entries
                                WHERE settlement_id = $1))`,
        [settlementId],
      );
      const differences = compare(
        payments.map((p: Record<string, any>) => ({
          id: p.payment_id,
          reference: p.reference,
          status: p.status,
          amount: new Decimal(p.amount),
          inPeriod: p.in_period === true,
        })),
        entries.map((e: Record<string, any>) => ({
          paymentReference: e.payment_reference,
          billerReference: e.biller_reference,
          amount: new Decimal(e.amount),
        })),
      );
      const [report] = await manager.query(
        `INSERT INTO reconciliation_reports (settlement_id) VALUES ($1) RETURNING report_id`,
        [settlementId],
      );
      for (const difference of differences) {
        await manager.query(
          `INSERT INTO reconciliation_differences
             (report_id, payment_id, payment_reference, description, resolution)
           VALUES ($1, $2, $3, $4, $5)`,
          [report.report_id, difference.paymentId, difference.paymentReference,
            difference.description, difference.resolution],
        );
      }
      return differences.length;
    });
  }

  // Runs in the application, which is the only part that may move money. Safe
  // to repeat: Payments changes only a payment that still waits for a result.
  async resolvePending(
    apply: (paymentId: string, response: BillerResponse) => Promise<unknown>,
  ): Promise<void> {
    const pending = await this.manager.query(
      `SELECT difference_id, payment_id, resolution FROM reconciliation_differences
       WHERE resolution IS NOT NULL AND resolved_at IS NULL`,
    );
    for (const row of pending) {
      await apply(
        row.payment_id,
        row.resolution === 'CONFIRMED'
          ? { outcome: 'CONFIRMED', billerReference: null }
          : { outcome: 'REFUSED', reason: 'The biller did not receive the payment' },
      );
      await this.manager.query(
        `UPDATE reconciliation_differences SET resolved_at = now() WHERE difference_id = $1`,
        [row.difference_id],
      );
    }
  }

  reports(): Promise<unknown[]> {
    return this.manager.query(`
      SELECT r.report_id AS "reportId", f.biller_id AS "billerId",
             f.business_date::text AS "businessDate", f.file_name AS "fileName",
             coalesce(json_agg(json_build_object(
               'paymentReference', d.payment_reference,
               'description', d.description,
               'resolved', d.resolved_at IS NOT NULL))
               FILTER (WHERE d.difference_id IS NOT NULL), '[]') AS differences
      FROM reconciliation_reports r
      JOIN settlement_files f USING (settlement_id)
      LEFT JOIN reconciliation_differences d USING (report_id)
      GROUP BY r.report_id, f.settlement_id
      ORDER BY r.generated_at DESC LIMIT 50`);
  }
}
