import { Decimal } from 'decimal.js';
import type { BillerResponse } from '../../payments/application/payment-ports';
import type { Payment } from '../../payments/domain/payment';
import type { BillerAdapter, Bill } from '../application/biller-adapter';
import { normalizeAquaCo, xmlValue } from '../domain/biller-response';

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function element(tag: string, value: string): string {
  return `<${tag}>${escapeXml(value)}</${tag}>`;
}

export class AquaCoAdapter implements BillerAdapter {
  constructor(private readonly baseUrl: string) {}

  async inquire(inputs: Record<string, string>): Promise<Bill> {
    const xml = await this.send(
      `<GetBillRequest>${element('CustomerNo', inputs.customerNumber)}</GetBillRequest>`,
    );
    const due = xml && xmlValue(xml, 'AmountDue');
    if (!due) {
      throw new Error('AquaCo inquiry failed');
    }
    return { amountDue: new Decimal(due) };
  }

  async submitPayment(payment: Payment): Promise<BillerResponse> {
    return this.read(
      await this.send(
        '<PayBillRequest>' +
          element('Ref', payment.reference) +
          element('CustomerNo', payment.billInputs.customerNumber) +
          element('Value', payment.amount.toFixed(2)) +
          '</PayBillRequest>',
      ),
    );
  }

  async queryPayment(payment: Payment): Promise<BillerResponse> {
    return this.read(
      await this.send(
        `<QueryRequest>${element('Ref', payment.reference)}</QueryRequest>`,
      ),
    );
  }

  private async send(body: string): Promise<string | null> {
    const response = await fetch(`${this.baseUrl}/soap`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml' },
      body,
    });
    return response.ok ? response.text() : null;
  }

  private read(xml: string | null): BillerResponse {
    return xml === null ? { outcome: 'NO_RESPONSE' } : normalizeAquaCo(xml);
  }
}
