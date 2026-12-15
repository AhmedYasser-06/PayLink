import { Account, Wallet } from './accounts-wallet.types';
import { AccountStatusService } from './account-status';
import { WalletLedgerService } from './wallet-ledger';

export interface PaymentCheckContext {
  payerAccount: Account;
  payerWallet: Wallet;
  billAmount: string; // exact decimal string, e.g. "350.00"
  serviceFee: string; // exact decimal string, e.g. "2.50"
  nowIso?: string;
}

export interface PaymentCheckResult {
  allowed: boolean;
  sourceWalletId?: string;
  reason?: string;
  blockedUntil?: string;
  dailySpendAfter?: string;
}

export interface PaymentCheckHandler {
  setNext(next: PaymentCheckHandler): PaymentCheckHandler;
  check(context: PaymentCheckContext): PaymentCheckResult;
}

function toCents(amount: string): number {
  const normalized = amount.trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) {
    throw new Error(`Invalid decimal amount: ${amount}`);
  }
  const isNegative = normalized.startsWith('-');
  const unsigned = isNegative ? normalized.slice(1) : normalized;
  const [whole, frac = ''] = unsigned.split('.');
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) {
    throw new Error(`Amount out of safe range: ${amount}`);
  }
  return isNegative ? -cents : cents;
}

function fromCents(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100);
  const rem = abs % 100;
  return `${sign}${whole}.${String(rem).padStart(2, '0')}`;
}

abstract class BasePaymentCheckHandler implements PaymentCheckHandler {
  private nextHandler?: PaymentCheckHandler;

  setNext(next: PaymentCheckHandler): PaymentCheckHandler {
    this.nextHandler = next;
    return next;
  }

  protected next(context: PaymentCheckContext): PaymentCheckResult {
    if (!this.nextHandler) {
      return { allowed: true };
    }
    return this.nextHandler.check(context);
  }

  abstract check(context: PaymentCheckContext): PaymentCheckResult;
}

export class BlockedAccountCheckHandler extends BasePaymentCheckHandler {
  constructor(private readonly accountStatus: AccountStatusService) {
    super();
  }

  check(context: PaymentCheckContext): PaymentCheckResult {
    const nowIso = context.nowIso ?? new Date().toISOString();
    if (this.accountStatus.isCurrentlyBlocked(context.payerAccount, nowIso)) {
      return {
        allowed: false,
        reason: context.payerAccount.blockReason ?? 'Account is currently blocked',
        blockedUntil: context.payerAccount.blockedUntil,
      };
    }
    return this.next(context);
  }
}

export class SingleTransactionLimitCheckHandler extends BasePaymentCheckHandler {
  private static readonly MIN_BILL_CENTS = 500; // 5.00 EGP
  private static readonly MAX_BILL_CENTS = 1000000; // 10,000.00 EGP

  check(context: PaymentCheckContext): PaymentCheckResult {
    const billCents = toCents(context.billAmount);
    if (
      billCents < SingleTransactionLimitCheckHandler.MIN_BILL_CENTS ||
      billCents > SingleTransactionLimitCheckHandler.MAX_BILL_CENTS
    ) {
      return {
        allowed: false,
        reason: 'Bill amount must be between 5.00 and 10000.00 EGP',
      };
    }
    return this.next(context);
  }
}

export class DailySpendLimitCheckHandler extends BasePaymentCheckHandler {
  private static readonly BASIC_DAILY_LIMIT_CENTS = 500000; // 5,000.00 EGP
  private static readonly VERIFIED_DAILY_LIMIT_CENTS = 3000000; // 30,000.00 EGP
  private readonly dailySpendByAccountAndDay = new Map<string, number>();

  private dayKey(accountId: string, nowIso: string): string {
    return `${accountId}:${nowIso.slice(0, 10)}`;
  }

  check(context: PaymentCheckContext): PaymentCheckResult {
    const nowIso = context.nowIso ?? new Date().toISOString();
    const billCents = toCents(context.billAmount);
    const feeCents = toCents(context.serviceFee);
    const txTotalCents = billCents + feeCents;

    const key = this.dayKey(context.payerAccount.id, nowIso);
    const currentSpentCents = this.dailySpendByAccountAndDay.get(key) ?? 0;
    const projectedSpentCents = currentSpentCents + txTotalCents;

    const limitCents =
      context.payerAccount.verificationLevel === 'verified'
        ? DailySpendLimitCheckHandler.VERIFIED_DAILY_LIMIT_CENTS
        : DailySpendLimitCheckHandler.BASIC_DAILY_LIMIT_CENTS;

    if (projectedSpentCents > limitCents) {
      return {
        allowed: false,
        reason: 'Daily spend limit exceeded',
        dailySpendAfter: fromCents(projectedSpentCents),
      };
    }

    const result = this.next(context);
    if (result.allowed) {
      this.dailySpendByAccountAndDay.set(key, projectedSpentCents);
      return {
        ...result,
        dailySpendAfter: fromCents(projectedSpentCents),
      };
    }

    return {
      ...result,
      dailySpendAfter: fromCents(currentSpentCents),
    };
  }
}

export class VelocityCheckHandler extends BasePaymentCheckHandler {
  private static readonly WINDOW_MS = 60_000; // 60 seconds
  private static readonly MAX_ATTEMPTS_IN_WINDOW = 5; // > 5 in 60s triggers block
  private static readonly COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes
  private readonly attemptsByAccount = new Map<string, number[]>();

  constructor(private readonly accountStatus: AccountStatusService) {
    super();
  }

  check(context: PaymentCheckContext): PaymentCheckResult {
    const nowIso = context.nowIso ?? new Date().toISOString();
    const nowMs = new Date(nowIso).getTime();
    const accountId = context.payerAccount.id;

    const previous = this.attemptsByAccount.get(accountId) ?? [];
    const activeWindow = previous.filter((ts) => nowMs - ts <= VelocityCheckHandler.WINDOW_MS);
    activeWindow.push(nowMs);
    this.attemptsByAccount.set(accountId, activeWindow);

    if (activeWindow.length > VelocityCheckHandler.MAX_ATTEMPTS_IN_WINDOW) {
      const blockedUntil = new Date(nowMs + VelocityCheckHandler.COOLDOWN_MS).toISOString();
      this.accountStatus.blockAccount({
        accountId,
        actorRole: 'admin',
        reason: 'Velocity rule exceeded: more than 5 payment attempts in 60 seconds',
        blockedUntil,
        nowIso,
      });

      return {
        allowed: false,
        reason: 'Too many payment attempts in 60 seconds; account blocked for 10 minutes',
        blockedUntil,
      };
    }

    return this.next(context);
  }
}

export class PaymentFraudPipeline {
  private readonly chain: PaymentCheckHandler;

  constructor(
    _walletLedger: WalletLedgerService,
    accountStatus: AccountStatusService,
  ) {
    const blocked = new BlockedAccountCheckHandler(accountStatus);
    const singleLimit = new SingleTransactionLimitCheckHandler();
    const dailyLimit = new DailySpendLimitCheckHandler();
    const velocity = new VelocityCheckHandler(accountStatus);

    blocked.setNext(singleLimit).setNext(dailyLimit).setNext(velocity);
    this.chain = blocked;
  }

  evaluate(context: PaymentCheckContext): PaymentCheckResult {
    const result = this.chain.check(context);
    return {
      ...result,
      sourceWalletId: context.payerWallet.id,
    };
  }
}