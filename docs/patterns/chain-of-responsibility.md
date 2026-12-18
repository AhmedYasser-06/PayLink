# Chain of Responsibility: Fraud Checks

| | |
|---|---|
| Module | Accounts, Wallet and Fraud Checks (Person 1) |
| Location | `backend/src/accounts-wallet/payment-checks.ts` |
| First version | Person 1, 2026-12-13, with Gemini (commit `431e86f`) |
| Refactoring | Person 3, 2026-12-17, with Claude Code, with Person 1's agreement (commit `2003823`) |

## 1. Problem

Before money is held, a payment must pass four checks in a fixed order: the account is not blocked, the bill is between 5 and 10,000 EGP, the day's total stays within the daily limit, and the account has not made more than 5 payments in 60 seconds. Each check can refuse the payment with its own clear reason. Writing all of them in one method makes every new rule change that method, and the order is easy to break.

Each check is a handler. A handler either refuses the payment or passes it to the next one. `PaymentFraudPipeline` builds the chain once.

## 2. Code before: the first chain (Person 1)

The first version kept its facts in memory. For example, the daily limit handler counted each account's spending in a `Map`, and the limits were written in the code:

```ts
export class DailySpendLimitCheckHandler extends BasePaymentCheckHandler {
  private static readonly BASIC_DAILY_LIMIT_CENTS = 500000; // 5,000.00 EGP
  private static readonly VERIFIED_DAILY_LIMIT_CENTS = 3000000; // 30,000.00 EGP
  private readonly dailySpendByAccountAndDay = new Map<string, number>();
  // ...
    const result = this.next(context);
    if (result.allowed) {
      this.dailySpendByAccountAndDay.set(key, projectedSpentCents);
  // ...
}
```

This had three problems:
- A restart forgot every account's spending.
- Two application instances would each count separately.
- The spending was counted when the checks passed, so a payment that failed later still used up the limit.

## 3. AI prompts

**First version (Person 1, Gemini).** From the prompt log of 2026-12-13:

> Implement the Chain of Responsibility fraud check pipeline for single/daily limits, velocity blocks, and blocked accounts, and add tests for the `10,000.00` EGP single-bill ceiling and already-blocked accounts.

**Refactoring (Person 3, Claude Code).** The full prompt and the decisions Person 3 made are in [task-13-accounts-and-wallet.md](../prompts/task-13-accounts-and-wallet.md). The decisions that affected the chain were: agents have the 30,000 EGP daily limit, and the day starts at midnight in Egypt.

## 4. AI answer and final code

The AI kept the four handlers and their order, but made them stateless. The caller now reads the facts from PostgreSQL, while it holds a lock on the account, and passes them in. The limits come from the settings instead of the code. A handler returns its refusal, or `null` to pass the payment on:

```ts
abstract class BasePaymentCheckHandler implements PaymentCheckHandler {
  private nextHandler?: PaymentCheckHandler;

  setNext(next: PaymentCheckHandler): PaymentCheckHandler {
    this.nextHandler = next;
    return next;
  }

  check(context: PaymentCheckContext): PaymentCheckResult {
    return (
      this.refuse(context) ??
      this.nextHandler?.check(context) ?? { allowed: true }
    );
  }

  protected abstract refuse(
    context: PaymentCheckContext,
  ): PaymentCheckResult | null;
}

export class DailySpendLimitCheckHandler extends BasePaymentCheckHandler {
  protected refuse(context: PaymentCheckContext) {
    const { rules } = context;
    const limit = context.hasHigherLimit
      ? rules.dailyLimitVerified
      : rules.dailyLimitBasic;
    return context.spentToday
      .plus(context.billAmount)
      .plus(context.serviceFee)
      .gt(limit)
      ? { allowed: false, reason: 'Daily spend limit exceeded' }
      : null;
  }
}

export class PaymentFraudPipeline {
  private readonly chain: PaymentCheckHandler;

  constructor() {
    this.chain = new BlockedAccountCheckHandler();
    this.chain
      .setNext(new SingleTransactionLimitCheckHandler())
      .setNext(new DailySpendLimitCheckHandler())
      .setNext(new VelocityCheckHandler());
  }

  evaluate(context: PaymentCheckContext): PaymentCheckResult {
    return this.chain.check(context);
  }
}
```

The velocity handler no longer blocks the account itself. It returns `blockAccount: true`, and the caller saves the block in the same transaction.

## 5. Tests

`payment-checks.spec.ts` tests every limit exactly at and just past its boundary. The PostgreSQL tests in `payments.module.integration.spec.ts` show that two payments at the same moment cannot both use the rest of the daily limit, that the day starts at midnight in Egypt, and that the sixth payment in a minute blocks the account for 10 minutes. Removing the lock on the account made the simultaneous-payments test fail.

## 6. Critique

**Person 3 (on the refactoring).** The AI kept the four checks and their order, which was right. But the new design depends on the caller locking the account before it reads the facts. If a future caller forgets the lock, two payments at the same moment can both pass the daily limit, and only a test catches this, not the compiler. It was also an AI choice to count rejected payments toward the velocity rule; that is stricter than counting only completed ones, and the brief does not say which is right. The stateless chain is easier to test, but each check is now very small, so the pattern mostly adds structure rather than removing code.

**Person 1 (on the first version):** _to be added by Person 1._
