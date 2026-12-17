import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { CreateAccountsAndWallets1797440814000 } from '../../../database/migrations/1797440814000-create-accounts-and-wallets';
import { CreateBillerCatalog1797440814100 } from '../../../database/migrations/1797440814100-create-biller-catalog';
import { CreatePaymentsAndFees1797440814588 } from '../../../database/migrations/1797440814588-create-payments-and-fees';
import { CreateBillerInteractions1797440815100 } from '../../../database/migrations/1797440815100-create-biller-interactions';
import { SeedFeeRules1797440815200 } from '../../../database/migrations/1797440815200-seed-fee-rules';
import { CatalogService } from '../application/catalog.service';
import { TOPUPNET_BILLER_ID } from '../presentation/topupnet-callback';
import { BillerAdapterFactory } from './biller-adapter.factory';
import { BillerInteractionRepository } from './biller-interaction.repository';

const url = process.env.TEST_DATABASE_URL;
const describeWithDatabase = url ? describe : describe.skip;

describeWithDatabase('Biller catalog and interactions on PostgreSQL', () => {
  const schema = `billers_test_${randomUUID().replaceAll('-', '')}`;
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    await dataSource.query(`CREATE SCHEMA ${schema}`);
    const runner = dataSource.createQueryRunner();
    await new CreateAccountsAndWallets1797440814000().up(runner);
    await new CreateBillerCatalog1797440814100().up(runner);
    await runner.query('CREATE TABLE audit_records (audit_id uuid PRIMARY KEY)');
    await new CreatePaymentsAndFees1797440814588().up(runner);
    await new CreateBillerInteractions1797440815100().up(runner);
    await new SeedFeeRules1797440815200().up(runner);
    await runner.release();
  });

  afterAll(async () => {
    await dataSource.query(`DROP SCHEMA ${schema} CASCADE`);
    await dataSource.destroy();
  });

  it('lists the three billers with their inputs', async () => {
    const catalog = new CatalogService(
      dataSource.manager,
      new BillerAdapterFactory({}),
    );
    const services = (await catalog.list()) as { requiredFields: string[] }[];

    expect(services.map((service) => service.requiredFields)).toEqual([
      ['customerNumber'],
      ['meterNumber'],
      ['phoneNumber'],
    ]);
  });

  it('logs a callback that matches no payment', async () => {
    await new BillerInteractionRepository().addCallback(
      dataSource.manager,
      {
        billerId: TOPUPNET_BILLER_ID,
        paymentReference: 'PL-none',
        response: { outcome: 'REFUSED', reason: 'No credit' },
      },
      { paymentId: null, isDuplicate: false, correlationError: 'No payment' },
    );

    const rows = await dataSource.query(
      'SELECT outcome, refusal_reason FROM biller_interactions',
    );
    expect(rows).toEqual([{ outcome: 'REFUSED', refusal_reason: 'No credit' }]);
  });
});
