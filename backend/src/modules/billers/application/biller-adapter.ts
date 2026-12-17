import { Decimal } from 'decimal.js';
import type { BillerPort } from '../../payments/application/payment-ports';

export interface Bill {
  amountDue: Decimal;
}

export interface BillerAdapter extends BillerPort {
  // Null for services with no bill to ask about (mobile top-up).
  inquire(inputs: Record<string, string>): Promise<Bill | null>;
}
