import { MigrationInterface, QueryRunner } from 'typeorm';

// Must run before the payments migration, which references billers and services.
export class CreateBillerCatalog1797440814100 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE billers (
        biller_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name text NOT NULL CHECK (btrim(name) <> ''),
        is_active boolean NOT NULL DEFAULT true,
        adapter_key text NOT NULL UNIQUE
      )`);
    await queryRunner.query(`
      CREATE TABLE biller_services (
        service_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        biller_id uuid NOT NULL REFERENCES billers (biller_id),
        name text NOT NULL CHECK (btrim(name) <> ''),
        service_type text NOT NULL CHECK (service_type IN
          ('ELECTRICITY', 'WATER', 'MOBILE_TOP_UP', 'INTERNET')),
        minimum_amount numeric(19,2) NOT NULL CHECK (minimum_amount > 0),
        maximum_amount numeric(19,2) NOT NULL,
        is_active boolean NOT NULL DEFAULT true,
        CHECK (maximum_amount >= minimum_amount),
        UNIQUE (service_id, biller_id)
      )`);
    await queryRunner.query(`
      CREATE TABLE required_input_fields (
        service_id uuid NOT NULL REFERENCES biller_services (service_id),
        field_name text NOT NULL,
        is_required boolean NOT NULL DEFAULT true,
        PRIMARY KEY (service_id, field_name)
      )`);
    await queryRunner.query(`
      INSERT INTO billers (biller_id, name, adapter_key) VALUES
        ('10000000-0000-4000-8000-000000000001', 'ElectroCo', 'electroco'),
        ('10000000-0000-4000-8000-000000000002', 'AquaCo', 'aquaco'),
        ('10000000-0000-4000-8000-000000000003', 'TopUpNet', 'topupnet');
      INSERT INTO biller_services
        (service_id, biller_id, name, service_type, minimum_amount, maximum_amount)
      VALUES
        ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001',
          'Electricity bill', 'ELECTRICITY', 5, 10000),
        ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002',
          'Water bill', 'WATER', 5, 10000),
        ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000003',
          'Mobile top-up', 'MOBILE_TOP_UP', 5, 10000);
      INSERT INTO required_input_fields (service_id, field_name) VALUES
        ('20000000-0000-4000-8000-000000000001', 'meterNumber'),
        ('20000000-0000-4000-8000-000000000002', 'customerNumber'),
        ('20000000-0000-4000-8000-000000000003', 'phoneNumber')`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE required_input_fields`);
    await queryRunner.query(`DROP TABLE biller_services`);
    await queryRunner.query(`DROP TABLE billers`);
  }
}
