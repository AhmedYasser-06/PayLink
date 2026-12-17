import { InvalidPaymentTransitionError } from './invalid-payment-transition.error';
import { PaymentStatus } from './payment-status';

// Refuses every operation by default; each state overrides only what it allows.
export abstract class PaymentState {
  abstract readonly status: PaymentStatus;

  markFundsHeld(): PaymentState {
    return this.refuse('markFundsHeld');
  }

  reject(): PaymentState {
    return this.refuse('reject');
  }

  markSentToBiller(): PaymentState {
    return this.refuse('markSentToBiller');
  }

  complete(): PaymentState {
    return this.refuse('complete');
  }

  fail(): PaymentState {
    return this.refuse('fail');
  }

  markUnknown(): PaymentState {
    return this.refuse('markUnknown');
  }

  markRefunded(): PaymentState {
    return this.refuse('markRefunded');
  }

  private refuse(operation: string): never {
    throw new InvalidPaymentTransitionError(this.status, operation);
  }
}

class InitiatedState extends PaymentState {
  readonly status = PaymentStatus.Initiated;

  override markFundsHeld(): PaymentState {
    return new FundsHeldState();
  }

  override reject(): PaymentState {
    return new RejectedState();
  }
}

class FundsHeldState extends PaymentState {
  readonly status = PaymentStatus.FundsHeld;

  override markSentToBiller(): PaymentState {
    return new SentToBillerState();
  }
}

class SentToBillerState extends PaymentState {
  readonly status = PaymentStatus.SentToBiller;

  override complete(): PaymentState {
    return new CompletedState();
  }

  override fail(): PaymentState {
    return new FailedState();
  }

  override markUnknown(): PaymentState {
    return new UnknownState();
  }
}

// No markRefunded here: an Unknown payment must be resolved to Failed first.
class UnknownState extends PaymentState {
  readonly status = PaymentStatus.Unknown;

  override complete(): PaymentState {
    return new CompletedState();
  }

  override fail(): PaymentState {
    return new FailedState();
  }
}

class FailedState extends PaymentState {
  readonly status = PaymentStatus.Failed;

  override markRefunded(): PaymentState {
    return new RefundedState();
  }
}

class CompletedState extends PaymentState {
  readonly status = PaymentStatus.Completed;
}

class RejectedState extends PaymentState {
  readonly status = PaymentStatus.Rejected;
}

class RefundedState extends PaymentState {
  readonly status = PaymentStatus.Refunded;
}

const STATES: Record<PaymentStatus, new () => PaymentState> = {
  Initiated: InitiatedState,
  FundsHeld: FundsHeldState,
  Rejected: RejectedState,
  SentToBiller: SentToBillerState,
  Completed: CompletedState,
  Failed: FailedState,
  Unknown: UnknownState,
  Refunded: RefundedState,
};

export function createPaymentState(status: PaymentStatus): PaymentState {
  return new STATES[status]();
}
