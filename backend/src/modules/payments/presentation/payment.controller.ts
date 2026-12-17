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
  UnauthorizedException,
} from '@nestjs/common';
import {
  ApiBody,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
} from '@nestjs/swagger';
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

// Set by the shared login guard, which does not exist yet. Until it does, every
// request is refused.
interface AuthenticatedRequest {
  account?: { id: string };
}

// Not registered in AppModule yet: it needs the real modules behind its ports.
@Controller('payments')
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
    const command = toPayBillRequest(body, idempotencyKey, accountId(request));
    try {
      return toPaymentResponse(await this.payments.payBill(command));
    } catch (error) {
      throw toHttpError(error);
    }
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
      accountId(request),
    );
    if (!payment) {
      throw new NotFoundException('Payment not found');
    }
    return toPaymentResponse(payment);
  }
}

function accountId(request: AuthenticatedRequest): string {
  if (!request.account) {
    throw new UnauthorizedException();
  }
  return request.account.id;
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
