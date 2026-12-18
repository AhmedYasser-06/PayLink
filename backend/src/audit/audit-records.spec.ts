import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { databaseOptions } from '../database/database.options';
import { insertAuditRecord } from './audit-records';

const url = process.env.TEST_DATABASE_URL;
const describeWithDatabase = url ? describe : describe.skip;

describeWithDatabase('the app database', () => {
  const schema = `paylink_app_${randomUUID().replaceAll('-', '')}`;
  let dataSource: DataSource;

  beforeAll(async () => {
    const setup = await new DataSource({ type: 'postgres', url }).initialize();
    await setup.query(`CREATE SCHEMA ${schema}`);
    await setup.destroy();
    // The same options as AppModule, so every migration runs in order on an empty schema.
    dataSource = await new DataSource({
      ...databaseOptions(url!),
      schema,
      extra: { options: `-c search_path=${schema}` },
    } as never).initialize();
  });
  afterAll(async () => {
    await dataSource?.query(`DROP SCHEMA ${schema} CASCADE`);
    await dataSource?.destroy();
  });

  it('runs every migration and saves an audit record by the system', async () => {
    const id = await insertAuditRecord(dataSource.manager, {
      actorAccountId: null,
      action: 'fee-income.recorded',
      targetType: 'payment',
      targetReference: 'pay-1',
      reason: 'Service fee of 2.50 EGP earned',
    });

    const [row] = await dataSource.query(`SELECT * FROM audit_records WHERE audit_id = $1`, [id]);
    expect(row).toMatchObject({
      actor_account_id: null,
      actor_reference: 'system',
      action: 'fee-income.recorded',
      target_reference: 'pay-1',
    });
    const [{ n }] = await dataSource.query(
      `SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = $1`,
      [schema],
    );
    expect(n).toBeGreaterThanOrEqual(20);
  });
});
