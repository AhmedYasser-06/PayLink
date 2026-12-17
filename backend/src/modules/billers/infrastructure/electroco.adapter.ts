import { Decimal } from 'decimal.js';
import type { BillerResponse } from '../../payments/application/payment-ports';
import type { Payment } from '../../payments/domain/payment';
import type { BillerAdapter, Bill } from '../application/biller-adapter';
import { normalizeElectroCo } from '../domain/biller-response';

export class ElectroCoAdapter implements BillerAdapter {
  constructor(private readonly baseUrl: string) {}

  async inquire(inputs: Record<string, string>): Promise<Bill> {
    const response = await fetch(
      `${this.baseUrl}/bills/${encodeURIComponent(inputs.meterNumber)}`,
    );
    if (!response.ok) {
      throw new Error(`ElectroCo inquiry failed: ${response.status}`);
    }
    const body = (await response.json()) as { amountDue: string };
    return { amountDue: new Decimal(body.amountDue) };
  }

  async submitPayment(payment: Payment): Promise<BillerResponse> {
    const response = await fetch(`${this.baseUrl}/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reference: payment.reference,
        meterNumber: payment.billInputs.meterNumber,
        amount: payment.amount.toFixed(2),
      }),
    });
    return this.read(response);
  }

  async queryPayment(payment: Payment): Promise<BillerResponse> {
    return this.read(
      await fetch(
        `${this.baseUrl}/payments/${encodeURIComponent(payment.reference)}`,
      ),
    );
  }

  private async read(response: Response): Promise<BillerResponse> {
    return response.ok
      ? normalizeElectroCo(await response.json())
      : { outcome: 'NO_RESPONSE' };
  }
}
