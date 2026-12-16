import { createPaymentState, PaymentState } from './payment-state';
import { PaymentStatus } from './payment-status';

export class PaymentLifecycle {
  private state: PaymentState;

  // A new payment starts in Initiated; a saved one resumes from its status.
  constructor(status = PaymentStatus.Initiated) {
    this.state = createPaymentState(status);
  }

  get status(): PaymentStatus {
    return this.state.status;
  }

  markFundsHeld(): void {
    this.state = this.state.markFundsHeld();
  }

  reject(): void {
    this.state = this.state.reject();
  }

  markSentToBiller(): void {
    this.state = this.state.markSentToBiller();
  }

  complete(): void {
    this.state = this.state.complete();
  }

  fail(): void {
    this.state = this.state.fail();
  }

  markUnknown(): void {
    this.state = this.state.markUnknown();
  }

  markRefunded(): void {
    this.state = this.state.markRefunded();
  }
}
