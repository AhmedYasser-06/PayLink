import { Decimal } from 'decimal.js';
import { SettlementEntry } from './compare';

const HEADER = 'payment_reference,biller_reference,amount';

export class SettlementFileError extends Error {}

// A file with any bad line is refused as a whole: a skipped line could make a
// received payment look missing, and its money would be released.
export function parseSettlementCsv(content: string): SettlementEntry[] {
  const [header, ...lines] = content.trim().split(/\r?\n/);
  if (header?.trim() !== HEADER) {
    throw new SettlementFileError(`The first line must be: ${HEADER}`);
  }
  return lines.map((line, index) => {
    const [reference, billerReference, amount, ...extra] = line
      .split(',')
      .map((value) => value.trim());
    if (!reference || extra.length > 0 || !/^\d{1,17}(\.\d{1,2})?$/.test(amount ?? '')) {
      throw new SettlementFileError(`Invalid line ${index + 2}`);
    }
    return {
      paymentReference: reference,
      billerReference: billerReference || null,
      amount: new Decimal(amount),
    };
  });
}
