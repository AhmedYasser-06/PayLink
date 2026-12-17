import { DomainEvent, EventBus } from '../events/domain-events';

export type SettlementFileReceived = Extract<DomainEvent, { type: 'settlement.file.received' }>;

export interface ReconciliationHandler {
  // Returns how many rows differ between the settlement file and PayLink's payment records.
  reconcile(e: SettlementFileReceived): Promise<{ differences: number }>;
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
