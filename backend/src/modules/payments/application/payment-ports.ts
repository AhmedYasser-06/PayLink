import { Decimal } from 'decimal.js';
import { EntityManager } from 'typeorm';
import type { AccountRole } from '../../../accounts-wallet/accounts-wallet.types';
import { Payment } from '../domain/payment';

// What Payment Processing needs from the modules of other team members.
// Methods that take a manager must do their work in that transaction.

// Injection tokens, because interfaces do not exist at run time.
export const ACCOUNTS_WALLET = Symbol('AccountsWalletPort');
export const BILLER = Symbol('BillerPort');
export const BILLER_INTERACTIONS = Symbol('BillerInteractionPort');
export const AUDIT = Symbol('AuditPort');
export const SETTINGS = Symbol('SettingsPort');

export interface AccountsWalletPort {
  getAccount(
    manager: EntityManager,
    accountId: string,
  ): Promise<{ role: AccountRole; walletId: string | null } | null>;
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
  | { outcome: 'CONFIRMED'; billerReference: string | null }
  | { outcome: 'ACCEPTED'; billerReference: string | null }
  | { outcome: 'REFUSED'; reason: string }
  | { outcome: 'NO_RESPONSE' };

export interface BillerPort {
  submitPayment(payment: Payment): Promise<BillerResponse>;
  // Asks for the result of a payment that was already submitted. REFUSED only
  // when the biller is definite; pending or not found is NO_RESPONSE.
  queryPayment(payment: Payment): Promise<BillerResponse>;
}

// A callback that Biller Integration has already authenticated and parsed.
export interface BillerCallback {
  billerId: string;
  // Unconfirmed: Person 2 must say whether every callback includes it.
  paymentReference: string;
  response: Extract<BillerResponse, { outcome: 'CONFIRMED' | 'REFUSED' }>;
}

// The biller_interactions log, which Biller Integration owns.
export interface BillerInteractionPort {
  countStatusQueries(
    manager: EntityManager,
    paymentId: string,
  ): Promise<number>;
  // Saves NO_RESPONSE until saveStatusAnswer replaces it.
  addStatusQuery(
    manager: EntityManager,
    payment: Payment,
    retryNo: number,
  ): Promise<void>;
  saveStatusAnswer(
    manager: EntityManager,
    paymentId: string,
    retryNo: number,
    response: BillerResponse,
  ): Promise<void>;
  addCallback(
    manager: EntityManager,
    callback: BillerCallback,
    result: {
      paymentId: string | null;
      isDuplicate: boolean;
      correlationError: string | null;
    },
  ): Promise<void>;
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
    billerTimeoutSeconds: number;
    // Counted from the moment the payment became Unknown.
    statusQueryMinutes: number[];
  }>;
}
