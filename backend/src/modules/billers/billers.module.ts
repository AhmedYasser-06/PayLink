import { DynamicModule, Module, ModuleMetadata } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  BILLER,
  BILLER_INTERACTIONS,
} from '../payments/application/payment-ports';
import { CatalogService } from './application/catalog.service';
import { BillerAdapterFactory } from './infrastructure/biller-adapter.factory';
import { BillerInteractionRepository } from './infrastructure/biller-interaction.repository';
import { BillerRouter } from './infrastructure/biller-router';
import { CatalogController } from './presentation/catalog.controller';
import { TopUpNetCallbackController } from './presentation/topupnet-callback.controller';

function createFactory(): BillerAdapterFactory {
  return new BillerAdapterFactory({
    electroco: process.env.ELECTROCO_URL ?? 'http://electroco:4000',
    aquaco: process.env.AQUACO_URL ?? 'http://aquaco:4000',
    topupnet: process.env.TOPUPNET_URL ?? 'http://topupnet:4000',
  });
}

// The ports Payments needs. Pass it to PaymentsModule.register.
@Module({})
export class BillerIntegrationModule {
  // The imports must export the DataSource.
  static register(imports: ModuleMetadata['imports']): DynamicModule {
    return {
      module: BillerIntegrationModule,
      imports,
      providers: [
        {
          provide: BILLER,
          inject: [DataSource],
          useFactory: (dataSource: DataSource) =>
            new BillerRouter(createFactory(), async (billerId) => {
              const [row] = await dataSource.query(
                `SELECT adapter_key FROM billers WHERE biller_id = $1`,
                [billerId],
              );
              return row?.adapter_key;
            }),
        },
        { provide: BILLER_INTERACTIONS, useClass: BillerInteractionRepository },
      ],
      exports: [BILLER, BILLER_INTERACTIONS],
    };
  }
}

// The catalog, inquiry and callback endpoints.
@Module({})
export class BillerApiModule {
  // The imports must export the DataSource, AccountsService (for the login
  // guard) and PaymentFollowUpService.
  static register(imports: ModuleMetadata['imports']): DynamicModule {
    return {
      module: BillerApiModule,
      imports,
      controllers: [CatalogController, TopUpNetCallbackController],
      providers: [
        {
          provide: CatalogService,
          inject: [DataSource],
          useFactory: (dataSource: DataSource) =>
            new CatalogService(dataSource.manager, createFactory()),
        },
      ],
    };
  }
}
