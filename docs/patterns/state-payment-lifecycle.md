# State Pattern: Payment Lifecycle

| | |
|---|---|
| Module | Payment Processing (Person 3) |
| Location | `backend/src/modules/payments/domain/` |
| Date | 2026-12-16 |
| AI tool | Claude Code (Claude Opus 5.5) |

Origin of the "before" code: PayLink had no payment code before this task. The AI wrote the initial version below during the same task, as a working starting point for the refactoring. It was not committed separately.

## 1. Problem

A payment has eight statuses, and each status allows only a few operations. An illegal transition can move money twice, for example refunding an `Unknown` payment that the biller later confirms.

In the initial version each method checks the current status itself. This works, but:

- The rules for one status are spread over several methods. To see what `Unknown` allows, you must read all seven.
- `complete()` and `fail()` repeat the same two-status condition.
- Each new operation needs its own guard. If a developer forgets it, the operation is allowed from every status.

## 2. Code before refactoring

`payment-lifecycle.ts`:

```ts
import { InvalidPaymentTransitionError } from './invalid-payment-transition.error';
import { PaymentStatus } from './payment-status';

export class PaymentLifecycle {
  private current = PaymentStatus.Initiated;

  get status(): PaymentStatus {
    return this.current;
  }

  markFundsHeld(): void {
    if (this.current !== PaymentStatus.Initiated) {
      throw new InvalidPaymentTransitionError(this.current, 'markFundsHeld');
    }
    this.current = PaymentStatus.FundsHeld;
  }

  reject(): void {
    if (this.current !== PaymentStatus.Initiated) {
      throw new InvalidPaymentTransitionError(this.current, 'reject');
    }
    this.current = PaymentStatus.Rejected;
  }

  markSentToBiller(): void {
    if (this.current !== PaymentStatus.FundsHeld) {
      throw new InvalidPaymentTransitionError(this.current, 'markSentToBiller');
    }
    this.current = PaymentStatus.SentToBiller;
  }

  complete(): void {
    if (
      this.current !== PaymentStatus.SentToBiller &&
      this.current !== PaymentStatus.Unknown
    ) {
      throw new InvalidPaymentTransitionError(this.current, 'complete');
    }
    this.current = PaymentStatus.Completed;
  }

  fail(): void {
    if (
      this.current !== PaymentStatus.SentToBiller &&
      this.current !== PaymentStatus.Unknown
    ) {
      throw new InvalidPaymentTransitionError(this.current, 'fail');
    }
    this.current = PaymentStatus.Failed;
  }

  markUnknown(): void {
    if (this.current !== PaymentStatus.SentToBiller) {
      throw new InvalidPaymentTransitionError(this.current, 'markUnknown');
    }
    this.current = PaymentStatus.Unknown;
  }

  markRefunded(): void {
    if (this.current !== PaymentStatus.Failed) {
      throw new InvalidPaymentTransitionError(this.current, 'markRefunded');
    }
    this.current = PaymentStatus.Refunded;
  }
}
```

## 3. AI prompt

These are the parts of the task prompt that requested the refactoring, quoted as written:

> Implement the domain-level Payment Lifecycle using the State Design Pattern.
>
> Keep the implementation independent of NestJS controllers, databases, Wallet, Biller Integration and Notifications.
>
> 4\. Because no previous Payment implementation exists, establish a minimal working lifecycle implementation before applying the State Pattern.
>
> 6\. Preserve the actual initial implementation as before-refactoring evidence.
>
> 7\. Refactor the implementation using the State Design Pattern.
>
> 8\. Ensure state-specific behavior is encapsulated appropriately. Do not merely rename an enum or transition map as the State Pattern.
>
> 9\. Run the same behavioral tests before and after refactoring to verify Pass-to-Pass behavior.
>
> 10\. Keep the final implementation simple, maintainable and consistent with the approved architecture.

The prompt also listed the allowed transitions, which match `docs/architecture.md` section 5.2.

## 4. AI proposal and final code

The AI proposed one class per status. The base class refuses every operation, and each status overrides only the operations it allows. `PaymentLifecycle` holds the current state object and delegates to it.

The code below is the AI proposal as approved in the original task.

Later change (persistence task): `PaymentLifecycle` now takes an optional starting status, so a saved payment resumes from its saved status. `payment-state.ts` gained a lookup from status to state class for this. The transition rules did not change, and the original 61 tests still pass.

Later change (orchestration tasks): `PaymentService` now uses the lifecycle and locks the payment row in PostgreSQL before every later change of status. This covers the last point in section 6. Simultaneous callbacks were tested.

`payment-state.ts`:

```ts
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

export class InitiatedState extends PaymentState {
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
```

`payment-lifecycle.ts`:

```ts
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
```

`payment-status.ts` and `invalid-payment-transition.error.ts` are the same before and after.

## 5. Test results

The same spec file, `payment-lifecycle.spec.ts`, ran against both versions without any edit.

| | Before | After |
|---|---|---|
| Lifecycle tests | 61 passed, 0 failed | 61 passed, 0 failed |

The 61 tests are: 1 initial status, 9 allowed transitions, 47 refused operations, 3 terminal statuses, and 1 for the `Unknown` refund rule.

To check that the tests detect errors, `markRefunded` was temporarily allowed from `Unknown`. Two tests failed, as they should. The change was then removed.

## 6. Proposed critique (AI draft)

Benefits:

- Everything a status allows is in one class.
- Refusal is the default, so a forgotten rule blocks an operation instead of allowing it.
- A refused operation throws before the state changes, so the payment keeps its status.

Trade-offs and points to question:

- The pattern needs more code: eight state classes and a base class replace one class with seven guards. For transitions alone, a lookup table would be shorter.
- `Completed`, `Rejected` and `Refunded` are nearly empty classes. They only inherit the refusals.
- Each operation name appears in both the base class and `PaymentLifecycle`, so a new operation must be added in two places.
- The pattern protects one object in memory. It does not stop two requests from changing the same payment at once. That needs the database row lock described in `docs/architecture.md` section 5.3.

## 7. Person 3's critique

The State Pattern makes payment transitions clearer and easier to maintain. Although using eight separate classes increases the amount of code, I think it is justified by the complexity of the payment lifecycle. However, the pattern alone does not solve concurrency issues.
