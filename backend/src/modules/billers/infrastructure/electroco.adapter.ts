import { createHmac } from 'node:crypto';
import { Decimal } from 'decimal.js';
import type { BillerResponse } from '../../payments/application/payment-ports';
import type { Payment } from '../../payments/domain/payment';
import type { BillerAdapter, Bill } from '../application/biller-adapter';
import { normalizeElectroCo } from '../domain/biller-response';

// ElectroCo API v2: new field names, amounts in piasters, signed requests.
export class ElectroCoAdapter implements BillerAdapter {
  constructor(
    private readonly baseUrl: string,
    private readonly secret = process.env.ELECTROCO_SECRET,
  ) {}

  async inquire(inputs: Record<string, string>): Promise<Bill> {
    const response = await this.send(
      'GET',
      `/v2/bills/${encodeURIComponent(inputs.meterNumber)}`,
    );
    if (!response.ok) {
      throw new Error(`ElectroCo inquiry failed: ${response.status}`);
    }
    const { due_piasters } = (await response.json()) as {
      due_piasters: number;
    };
    if (!Number.isInteger(due_piasters)) {
      throw new Error('ElectroCo sent an invalid amount');
    }
    return { amountDue: new Decimal(due_piasters).div(100) };
  }

  async submitPayment(payment: Payment): Promise<BillerResponse> {
    const body = JSON.stringify({
      payment_ref: payment.reference,
      meter_id: payment.billInputs.meterNumber,
      amount_piasters: payment.amount.times(100).toNumber(),
    });
    return this.read(await this.send('POST', '/v2/payments', body));
  }

  async queryPayment(payment: Payment): Promise<BillerResponse> {
    const path = `/v2/payments/${encodeURIComponent(payment.reference)}`;
    return this.read(await this.send('GET', path));
  }

  // The signature covers the method, path and body.
  private send(method: string, path: string, body = ''): Promise<Response> {
    if (!this.secret) {
      throw new Error('ELECTROCO_SECRET is not set');
    }
    const signature = createHmac('sha256', this.secret)
      .update(`${method}\n${path}\n${body}`)
      .digest('hex');
    return fetch(`${this.baseUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-Signature': signature,
      },
      body: body || undefined,
    });
  }

  private async read(response: Response): Promise<BillerResponse> {
    return response.ok
      ? normalizeElectroCo(await response.json())
      : { outcome: 'NO_RESPONSE' };
  }
}
