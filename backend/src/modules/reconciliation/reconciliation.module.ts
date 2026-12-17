import { DynamicModule, Module, ModuleMetadata } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ReconciliationController } from './reconciliation.controller';
import { ReconciliationService } from './reconciliation.service';

@Module({})
export class ReconciliationModule {
  // The imports must export the DataSource, EVENT_BUS, AccountsService (for the
  // login guard) and PaymentService.
  static register(imports: ModuleMetadata['imports']): DynamicModule {
    return {
      module: ReconciliationModule,
      imports,
      controllers: [ReconciliationController],
      providers: [
        {
          provide: ReconciliationService,
          inject: [DataSource],
          useFactory: (dataSource: DataSource) =>
            new ReconciliationService(dataSource.manager),
        },
      ],
    };
  }
}
