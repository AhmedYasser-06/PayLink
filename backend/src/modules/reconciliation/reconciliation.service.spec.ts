import { createTestDatabase } from '../../../test/test-database';
import { CreateReconciliation1797440815600 } from '../../database/migrations/1797440815600-create-reconciliation';
import { ReconciliationService } from './reconciliation.service';

const url = process.env.TEST_DATABASE_URL;
const describeWithDatabase = url ? describe : describe.skip;

describeWithDatabase('ReconciliationService on PostgreSQL', () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;

  beforeAll(async () => {
    database = await createTestDatabase(url!);
    const runner = database.dataSource.createQueryRunner();
    await new CreateReconciliation1797440815600().up(runner);
    await runner.release();
  });

  afterAll(() => database.drop());

  it('saves a file once and reports what differs', async () => {
    const service = new ReconciliationService(database.dataSource.manager);
    const upload = {
      billerId: database.ids.biller,
      businessDate: '2026-12-17',
      fileName: 'a.csv',
      content: 'payment_reference,biller_reference,amount\nPL-missing,E1,10.00',
    };

    expect(await service.save(upload)).toEqual({ rows: 1, duplicate: false });
    expect(await service.save(upload)).toEqual({ rows: 1, duplicate: true });
    expect(await service.reconcile(upload.billerId, 'a.csv')).toEqual({ differences: 1 });
    expect(await service.reconcile(upload.billerId, 'a.csv')).toEqual({ differences: 0 });

    const [report] = (await service.reports()) as { differences: unknown[] }[];
    expect(report.differences).toHaveLength(1);

    await service.resolvePending(async () => {
      throw new Error('nothing to resolve');
    });
  });
});
