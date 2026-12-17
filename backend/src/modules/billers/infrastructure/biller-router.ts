import type {
  BillerPort,
  BillerResponse,
} from '../../payments/application/payment-ports';
import type { Payment } from '../../payments/domain/payment';
import { BillerAdapterFactory } from './biller-adapter.factory';

// The single BillerPort that Payments sees. It picks the adapter by biller.
export class BillerRouter implements BillerPort {
  constructor(
    private readonly factory: BillerAdapterFactory,
    private readonly findAdapterKey: (billerId: string) => Promise<string>,
  ) {}

  async submitPayment(payment: Payment): Promise<BillerResponse> {
    return (await this.adapter(payment)).submitPayment(payment);
  }

  async queryPayment(payment: Payment): Promise<BillerResponse> {
    return (await this.adapter(payment)).queryPayment(payment);
  }

  private async adapter(payment: Payment) {
    return this.factory.create(await this.findAdapterKey(payment.billerId));
  }
}
