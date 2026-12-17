import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  OnModuleInit,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation } from '@nestjs/swagger';
import { AuthGuard, Roles } from '../../accounts-wallet/auth.guard';
import { EVENT_BUS } from '../../events/domain-events';
import type { EventBus } from '../../events/domain-events';
import { PaymentService } from '../payments/application/payment.service';
import { ReconciliationService } from './reconciliation.service';
import { SettlementFileError } from './settlement-csv';

@Controller('reconciliation')
@UseGuards(AuthGuard)
@Roles('admin', 'support')
@ApiBearerAuth()
export class ReconciliationController implements OnModuleInit {
  constructor(
    private readonly reconciliation: ReconciliationService,
    private readonly payments: PaymentService,
    @Inject(EVENT_BUS) private readonly bus: EventBus,
  ) {}

  // The worker writes the report; this process then settles Unknown payments.
  onModuleInit(): void {
    this.bus.subscribe('reconciliation.report.ready', () =>
      this.reconciliation.resolvePending((id, response) =>
        this.payments.applyBillerResponse(id, response),
      ),
    );
  }

  @Post('settlements')
  @HttpCode(202)
  @ApiOperation({ summary: 'Upload a settlement file' })
  @ApiBody({
    schema: {
      example: {
        billerId: '10000000-0000-4000-8000-000000000001',
        businessDate: '2026-12-17',
        fileName: 'electroco-2026-12-17.csv',
        content: 'payment_reference,biller_reference,amount\nPL-1,E1,350.00',
      },
    },
  })
  async upload(@Body() body: Record<string, unknown>) {
    const { billerId, businessDate, fileName, content } = body ?? {};
    if (
      typeof billerId !== 'string' ||
      typeof businessDate !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(businessDate) ||
      typeof fileName !== 'string' ||
      typeof content !== 'string'
    ) {
      throw new BadRequestException('billerId, businessDate, fileName and content are required');
    }
    try {
      const saved = await this.reconciliation.save({ billerId, businessDate, fileName, content });
      if (!saved.duplicate) {
        await this.bus.publish({
          type: 'settlement.file.received',
          billerId,
          fileName,
          rows: saved.rows,
          occurredAt: new Date().toISOString(),
        });
      }
      return saved;
    } catch (error) {
      if (error instanceof SettlementFileError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  @Get('reports')
  @ApiOperation({ summary: 'Latest reconciliation reports' })
  reports() {
    return this.reconciliation.reports();
  }
}
