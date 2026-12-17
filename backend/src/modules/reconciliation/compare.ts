import { Decimal } from 'decimal.js';

export interface SettlementEntry {
  paymentReference: string;
  billerReference: string | null;
  amount: Decimal;
}

export interface LocalPayment {
  id: string;
  reference: string;
  status: string;
  amount: Decimal;
  // True when it was sent to the biller on the day the file covers.
  inPeriod: boolean;
}

export interface Difference {
  paymentId: string | null;
  paymentReference: string;
  description: string;
  // Set only for an Unknown payment that the file settles.
  resolution: 'CONFIRMED' | 'REFUSED' | null;
}

// Final states are only flagged for support, never changed.
export function compare(
  payments: LocalPayment[],
  entries: SettlementEntry[],
): Difference[] {
  const byReference = new Map(payments.map((p) => [p.reference, p]));
  const listed = new Set<string>();
  const differences: Difference[] = [];
  const flag = (
    reference: string,
    description: string,
    paymentId: string | null = null,
    resolution: Difference['resolution'] = null,
  ) =>
    differences.push({
      paymentId,
      paymentReference: reference,
      description,
      resolution,
    });

  for (const entry of entries) {
    const reference = entry.paymentReference;
    const payment = byReference.get(reference);
    if (!payment) {
      flag(reference, 'The biller lists a payment PayLink does not have');
      continue;
    }
    if (listed.has(reference)) {
      flag(reference, 'Listed more than once', payment.id);
      continue;
    }
    listed.add(reference);
    if (!payment.amount.equals(entry.amount)) {
      flag(reference, 'Amounts differ', payment.id);
    } else if (payment.status === 'Unknown') {
      flag(reference, 'Unknown payment received by the biller', payment.id, 'CONFIRMED');
    } else if (payment.status !== 'Completed') {
      flag(reference, `The biller lists a payment that is ${payment.status}`, payment.id);
    }
  }

  for (const payment of payments) {
    if (!payment.inPeriod || listed.has(payment.reference)) {
      continue;
    }
    if (payment.status === 'Completed') {
      flag(payment.reference, 'Completed but missing from the file', payment.id);
    } else if (payment.status === 'Unknown') {
      flag(payment.reference, 'Unknown payment the biller did not receive', payment.id, 'REFUSED');
    }
  }
  return differences;
}
