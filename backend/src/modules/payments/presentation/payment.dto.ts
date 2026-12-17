import { BadRequestException } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { Decimal } from 'decimal.js';
import { PayBillRequest } from '../application/payment.service';
import { Payment } from '../domain/payment';
import { PaymentStatus } from '../domain/payment-status';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
// Fits NUMERIC(19,2).
const MONEY = /^\d{1,17}(\.\d{1,2})?$/;

const money = { pattern: MONEY.source, example: '350.00' };

// Documentation only; toPayBillRequest checks the body.
export class PayBillBody {
  @ApiProperty({ format: 'uuid' })
  beneficiaryAccountId: string;

  @ApiProperty({ format: 'uuid' })
  billerId: string;

  @ApiProperty({ format: 'uuid' })
  serviceId: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string' },
    example: { meterNumber: '123' },
  })
  billInputs: Record<string, string>;

  @ApiProperty(money)
  amount: string;

  @ApiProperty({
    ...money,
    description: 'Amount plus fee, as the payer accepted it',
  })
  confirmedTotal: string;
}

export class PaymentResponse {
  @ApiProperty()
  reference: string;

  @ApiProperty({ enum: Object.values(PaymentStatus) })
  status: string;

  @ApiProperty(money)
  amount: string;

  @ApiProperty(money)
  serviceFee: string;

  @ApiProperty(money)
  total: string;

  @ApiProperty({ type: String, nullable: true })
  failureReason: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt: string;
}

// The initiator comes from the login, never from the request body.
export function toPayBillRequest(
  body: unknown,
  idempotencyKey: string | undefined,
  initiatorAccountId: string,
): PayBillRequest {
  if (typeof body !== 'object' || body === null) {
    throw new BadRequestException('A JSON body is required');
  }
  if (!idempotencyKey?.trim() || idempotencyKey.length > 255) {
    throw new BadRequestException(
      'An Idempotency-Key header of at most 255 characters is required',
    );
  }
  const fields = body as Record<string, unknown>;
  const text = (name: string, pattern: RegExp): string => {
    const value = fields[name];
    if (typeof value !== 'string' || !pattern.test(value)) {
      throw new BadRequestException(`${name} is missing or invalid`);
    }
    return value;
  };
  const { billInputs } = fields;
  if (
    typeof billInputs !== 'object' ||
    billInputs === null ||
    Array.isArray(billInputs) ||
    !Object.values(billInputs).every((value) => typeof value === 'string')
  ) {
    throw new BadRequestException('billInputs must contain only text values');
  }
  return {
    initiatorAccountId,
    beneficiaryAccountId: text('beneficiaryAccountId', UUID),
    billerId: text('billerId', UUID),
    serviceId: text('serviceId', UUID),
    billInputs: billInputs as Record<string, string>,
    amount: new Decimal(text('amount', MONEY)),
    confirmedTotal: new Decimal(text('confirmedTotal', MONEY)),
    idempotencyKey,
  };
}

export function toPaymentResponse(payment: Payment): PaymentResponse {
  return {
    reference: payment.reference,
    status: payment.lifecycle.status,
    amount: payment.amount.toFixed(2),
    serviceFee: payment.serviceFee.toFixed(2),
    total: payment.amount.plus(payment.serviceFee).toFixed(2),
    failureReason: payment.failureReason,
    createdAt: payment.createdAt.toISOString(),
  };
}
