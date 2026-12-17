import { timingSafeEqual } from 'node:crypto';
import type { BillerCallback } from '../../payments/application/payment-ports';
import { normalizeTopUpNet } from '../domain/biller-response';

export const TOPUPNET_BILLER_ID = '10000000-0000-4000-8000-000000000003';

export function isValidSecret(
  received: string | undefined,
  expected: string | undefined,
): boolean {
  if (!received || !expected) {
    return false;
  }
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Null when the body is not a final result for a payment we can name.
export function parseTopUpNetCallback(body: unknown): BillerCallback | null {
  const { reference } = (body ?? {}) as { reference?: unknown };
  const response = normalizeTopUpNet(body);
  if (
    typeof reference !== 'string' ||
    !reference ||
    (response.outcome !== 'CONFIRMED' && response.outcome !== 'REFUSED')
  ) {
    return null;
  }
  return {
    billerId: TOPUPNET_BILLER_ID,
    paymentReference: reference,
    response,
  };
}
