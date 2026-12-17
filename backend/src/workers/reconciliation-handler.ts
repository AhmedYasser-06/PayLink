import { Logger } from '@nestjs/common';
import { DomainEvent, EventBus } from '../events/domain-events';

export type SettlementFileReceived = Extract<DomainEvent, { type: 'settlement.file.received' }>;

export interface ReconciliationHandler {
  // Returns how many rows differ between the settlement file and PayLink's payment records.
  reconcile(e: SettlementFileReceived): Promise<{ differences: number }>;
}

// TODO(Person 2): replace with the real reconciliation logic (compare settlement rows with payments,
// flag differences for support review, never change a final payment state).
export class LoggingReconciliationHandler implements ReconciliationHandler {
  private readonly logger = new Logger(LoggingReconciliationHandler.name);

  reconcile(e: SettlementFileReceived): Promise<{ differences: number }> {
    this.logger.log(`Settlement file ${e.fileName} from ${e.billerId}: ${e.rows} rows received`);
    return Promise.resolve({ differences: 0 });
  }
}

export function subscribeReconciliation(bus: EventBus, handler: ReconciliationHandler): void {
  bus.subscribe('settlement.file.received', async (e) => {
    const { differences } = await handler.reconcile(e);
    await bus.publish({
      type: 'reconciliation.report.ready',
      billerId: e.billerId,
      differences,
      occurredAt: new Date().toISOString(),
    });
  });
}
