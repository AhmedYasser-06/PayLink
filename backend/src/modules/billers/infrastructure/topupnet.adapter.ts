import type { BillerResponse } from '../../payments/application/payment-ports';
import type { Payment } from '../../payments/domain/payment';
import type { BillerAdapter } from '../application/biller-adapter';
import { normalizeTopUpNet } from '../domain/biller-response';

export class TopUpNetAdapter implements BillerAdapter {
  constructor(private readonly baseUrl: string) {}

  // A top-up has no bill: the customer chooses the amount.
  async inquire(): Promise<null> {
    return null;
  }

  async submitPayment(payment: Payment): Promise<BillerResponse> {
    const response = await fetch(`${this.baseUrl}/topups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reference: payment.reference,
        phoneNumber: payment.billInputs.phoneNumber,
        amount: payment.amount.toFixed(2),
      }),
    });
    return this.read(response);
  }

  async queryPayment(payment: Payment): Promise<BillerResponse> {
    return this.read(
      await fetch(
        `${this.baseUrl}/topups/${encodeURIComponent(payment.reference)}`,
      ),
    );
  }

  private async read(response: Response): Promise<BillerResponse> {
    return response.ok
      ? normalizeTopUpNet(await response.json())
      : { outcome: 'NO_RESPONSE' };
  }
}
