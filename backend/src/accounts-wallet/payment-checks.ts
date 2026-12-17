import { Decimal } from 'decimal.js';

export interface PaymentRules {
  dailyLimitBasic: Decimal;
  dailyLimitVerified: Decimal;
  singlePaymentMin: Decimal;
  singlePaymentMax: Decimal;
  velocityMaxPayments: number;
  velocityWindowSeconds: number;
}

export interface PaymentCheckContext {
  isBlocked: boolean;
  // Verified customers and agents have the higher daily limit.
  hasHigherLimit: boolean;
  billAmount: Decimal;
  serviceFee: Decimal;
  // Without this payment. Includes fees.
  spentToday: Decimal;
  // In the velocity window, including this payment.
  recentPayments: number;
  rules: PaymentRules;
}

export interface PaymentCheckResult {
  allowed: boolean;
  reason?: string;
  // True when the account must also be blocked for a while.
  blockAccount?: boolean;
}

export interface PaymentCheckHandler {
  setNext(next: PaymentCheckHandler): PaymentCheckHandler;
  check(context: PaymentCheckContext): PaymentCheckResult;
}

// The handlers keep no data, so every application instance gives the same
// answer. The caller reads the facts while it holds the lock on the account.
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

export class BlockedAccountCheckHandler extends BasePaymentCheckHandler {
  protected refuse({ isBlocked }: PaymentCheckContext) {
    return isBlocked
      ? { allowed: false, reason: 'Account is currently blocked' }
      : null;
  }
}

export class SingleTransactionLimitCheckHandler extends BasePaymentCheckHandler {
  protected refuse({ billAmount, rules }: PaymentCheckContext) {
    const { singlePaymentMin: min, singlePaymentMax: max } = rules;
    return billAmount.lt(min) || billAmount.gt(max)
      ? {
          allowed: false,
          reason: `Bill amount must be between ${min.toFixed(2)} and ${max.toFixed(2)} EGP`,
        }
      : null;
  }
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

export class VelocityCheckHandler extends BasePaymentCheckHandler {
  protected refuse({ recentPayments, rules }: PaymentCheckContext) {
    return recentPayments > rules.velocityMaxPayments
      ? {
          allowed: false,
          reason: `Too many payments in ${rules.velocityWindowSeconds} seconds; account temporarily blocked`,
          blockAccount: true,
        }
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
