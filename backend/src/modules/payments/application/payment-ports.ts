import { Decimal } from 'decimal.js';
import { EntityManager } from 'typeorm';
import type { AccountRole } from '../../../accounts-wallet/accounts-wallet.types';
import { Payment } from '../domain/payment';

// What Payment Processing needs from the modules of other team members.
// Methods that take a manager must do their work in that transaction.

export interface AccountsWalletPort {
  getAccount(
    manager: EntityManager,
    accountId: string,
  ): Promise<{ role: AccountRole; walletId: string }>;
  // Returns why the payment is not allowed, or null when it is.
  checkPayment(
    manager: EntityManager,
    payment: Payment,
  ): Promise<string | null>;
  // Holds amount plus fee. Returns false when the balance is too low.
  hold(manager: EntityManager, payment: Payment): Promise<boolean>;
  capture(manager: EntityManager, payment: Payment): Promise<void>;
  release(manager: EntityManager, payment: Payment): Promise<void>;
  // Returns the ID of the new ledger entry.
  creditCommission(
    manager: EntityManager,
    paymentId: string,
    agentAccountId: string,
    amount: Decimal,
  ): Promise<string>;
}

export type BillerResponse =
  | { outcome: 'CONFIRMED' | 'ACCEPTED'; billerReference: string | null }
  | { outcome: 'REFUSED'; reason: string }
  | { outcome: 'NO_RESPONSE' };

export interface BillerPort {
  // Applies the 10 second limit and returns NO_RESPONSE when it passes.
  submitPayment(payment: Payment): Promise<BillerResponse>;
}

export interface AuditPort {
  // Returns the ID of the new audit record.
  recordFeeIncome(
    manager: EntityManager,
    paymentId: string,
    amount: Decimal,
  ): Promise<string>;
}

export interface SettingsPort {
  getPaymentSettings(manager: EntityManager): Promise<{
    commissionRate: Decimal;
    callbackTimeoutMinutes: number;
  }>;
}
