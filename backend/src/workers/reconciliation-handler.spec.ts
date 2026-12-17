import { DomainEvent, InProcessEventBus } from '../events/domain-events';
import { LoggingReconciliationHandler, subscribeReconciliation } from './reconciliation-handler';

describe('subscribeReconciliation', () => {
  it('publishes reconciliation.report.ready after a settlement file is received', async () => {
    const bus = new InProcessEventBus();
    const reports: DomainEvent[] = [];
    bus.subscribe('reconciliation.report.ready', (e) => {
      reports.push(e);
    });
    subscribeReconciliation(bus, new LoggingReconciliationHandler());
    subscribeReconciliation(bus, { reconcile: async () => ({ differences: 0 }) });

    await bus.publish({
      type: 'settlement.file.received',
      billerId: 'bil-1',
      fileName: 'electricity-2026-12-16.csv',
      rows: 42,
      occurredAt: '2026-12-17T02:00:00.000Z',
    });

    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({
      type: 'reconciliation.report.ready',
      billerId: 'bil-1',
      differences: 0,
    });
  });
});
