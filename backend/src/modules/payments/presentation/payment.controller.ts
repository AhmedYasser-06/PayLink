import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
} from '@nestjs/swagger';
import { AuthGuard, Roles } from '../../../accounts-wallet/auth.guard';
import type { AuthenticatedRequest } from '../../../accounts-wallet/auth.guard';
import { FeeRuleNotFoundError } from '../../fees/application/fees';
import { PaymentService } from '../application/payment.service';
import { IdempotencyConflictError } from '../domain/idempotency-conflict.error';
import {
  InvalidPaymentAmountError,
  PaymentNotAllowedError,
  PaymentTotalChangedError,
} from '../domain/payment-request.error';
import {
  PayBillBody,
  PaymentResponse,
  toPayBillRequest,
  toPaymentResponse,
} from './payment.dto';

@Controller('payments')
@UseGuards(AuthGuard)
@ApiBearerAuth()
export class PaymentController {
  constructor(private readonly payments: PaymentService) {}

  // 200, not 201: a retry returns the payment that already exists.
  @Post()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Pay a bill from the wallet of the logged-in account',
  })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiBody({ type: PayBillBody })
  @ApiOkResponse({ type: PaymentResponse })
  @ApiResponse({ status: 400, description: 'Invalid data' })
  @ApiResponse({ status: 401, description: 'Not logged in' })
  @ApiResponse({ status: 403, description: 'May not pay for this customer' })
  @ApiResponse({
    status: 409,
    description: 'TOTAL_CHANGED or IDEMPOTENCY_CONFLICT',
  })
  async pay(
    @Req() request: AuthenticatedRequest,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: unknown,
  ): Promise<PaymentResponse> {
    const command = toPayBillRequest(
      body,
      idempotencyKey,
      request.account.id,
    );
    try {
      return toPaymentResponse(await this.payments.payBill(command));
    } catch (error) {
      throw toHttpError(error);
    }
  }

  // Before ':reference', which would otherwise match this path.
  @Get(':reference/history')
  @Roles('support', 'admin')
  @ApiOperation({
    summary: 'Find any payment and its full status history (support, admin)',
  })
  @ApiResponse({ status: 403, description: 'Not support or admin' })
  @ApiResponse({ status: 404, description: 'Not found' })
  async history(@Param('reference') reference: string) {
    const found = await this.payments.findWithHistory(reference);
    if (!found) {
      throw new NotFoundException('Payment not found');
    }
    return Object.assign(toPaymentResponse(found.payment), {
      history: found.history.map((change) => ({
        from: change.previousStatus,
        to: change.newStatus,
        at: change.changedAt.toISOString(),
        reason: change.reason,
      })),
    });
  }

  @Get(':reference')
  @ApiOperation({ summary: 'Get a payment as its payer or beneficiary' })
  @ApiOkResponse({ type: PaymentResponse })
  @ApiResponse({ status: 401, description: 'Not logged in' })
  @ApiResponse({ status: 404, description: 'Not found or not visible' })
  async get(
    @Req() request: AuthenticatedRequest,
    @Param('reference') reference: string,
  ): Promise<PaymentResponse> {
    const payment = await this.payments.getPayment(
      reference,
      request.account.id,
    );
    if (!payment) {
      throw new NotFoundException('Payment not found');
    }
    return toPaymentResponse(payment);
  }
}

function toHttpError(error: unknown): unknown {
  if (error instanceof PaymentTotalChangedError) {
    return new ConflictException({
      code: 'TOTAL_CHANGED',
      message: error.message,
      newTotal: error.newTotal.toFixed(2),
    });
  }
  if (error instanceof IdempotencyConflictError) {
    return new ConflictException({
      code: 'IDEMPOTENCY_CONFLICT',
      message: error.message,
    });
  }
  if (error instanceof PaymentNotAllowedError) {
    return new ForbiddenException(error.message);
  }
  if (
    error instanceof InvalidPaymentAmountError ||
    error instanceof FeeRuleNotFoundError
  ) {
    return new BadRequestException(error.message);
  }
  return error;
}
