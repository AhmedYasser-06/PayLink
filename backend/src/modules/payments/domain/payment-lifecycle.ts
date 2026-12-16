import { InitiatedState, PaymentState } from './payment-state';
import { PaymentStatus } from './payment-status';

export class PaymentLifecycle {
  private state: PaymentState = new InitiatedState();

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
