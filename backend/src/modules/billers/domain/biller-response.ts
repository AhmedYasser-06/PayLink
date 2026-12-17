import type { BillerResponse } from '../../payments/application/payment-ports';

// Turns each biller's own format into the one format Payments understands.
// Anything unclear is NO_RESPONSE, because a refusal releases the held money.

const NO_RESPONSE: BillerResponse = { outcome: 'NO_RESPONSE' };

const AQUACO_REFUSALS: Record<string, string> = {
  '14': 'Unknown customer number',
  '51': 'The amount is higher than the bill',
};

function asObject(body: unknown): Record<string, unknown> {
  return typeof body === 'object' && body !== null
    ? (body as Record<string, unknown>)
    : {};
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

export function xmlValue(xml: string, tag: string): string | null {
  return text(new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(xml)?.[1]);
}

export function normalizeElectroCo(body: unknown): BillerResponse {
  const { status, transactionId, reason } = asObject(body);
  if (status === 'PAID') {
    return { outcome: 'CONFIRMED', billerReference: text(transactionId) };
  }
  if (status === 'REFUSED') {
    return {
      outcome: 'REFUSED',
      reason: text(reason) ?? 'ElectroCo refused the payment',
    };
  }
  return NO_RESPONSE;
}

export function normalizeAquaCo(xml: string): BillerResponse {
  const code = xmlValue(xml, 'Code');
  if (code === '00') {
    return { outcome: 'CONFIRMED', billerReference: xmlValue(xml, 'Receipt') };
  }
  const reason = code === null ? undefined : AQUACO_REFUSALS[code];
  return reason ? { outcome: 'REFUSED', reason } : NO_RESPONSE;
}

export function normalizeTopUpNet(body: unknown): BillerResponse {
  const { status, requestId, reason } = asObject(body);
  switch (status) {
    case 'accepted':
      return { outcome: 'ACCEPTED', billerReference: text(requestId) };
    case 'success':
      return { outcome: 'CONFIRMED', billerReference: text(requestId) };
    case 'failed':
      return { outcome: 'REFUSED', reason: text(reason) ?? 'The top-up failed' };
    default:
      return NO_RESPONSE;
  }
}
