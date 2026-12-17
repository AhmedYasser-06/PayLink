import { Decimal } from 'decimal.js';
import { Column, Entity, PrimaryColumn } from 'typeorm';
import { MONEY } from '../database/numeric-column';

@Entity('accounts')
export class AccountEntity {
  @PrimaryColumn('uuid', { name: 'account_id' })
  id: string;

  @Column('text', { name: 'account_type' })
  type: 'CUSTOMER' | 'AGENT' | 'STAFF';

  @Column('text', { name: 'full_name' })
  fullName: string;

  @Column('text', { name: 'phone_number' })
  phoneNumber: string;

  @Column('text', { name: 'email' })
  email: string;

  @Column('text', { name: 'passcode_hash' })
  passcodeHash: string;

  @Column('text', { name: 'verification_level', nullable: true })
  verificationLevel: 'BASIC' | 'VERIFIED' | null;

  @Column('text', { name: 'staff_role', nullable: true })
  staffRole: 'ADMIN' | 'SUPPORT' | null;

  @Column('boolean', { name: 'is_blocked' })
  isBlocked: boolean;

  // Null for a permanent block.
  @Column('timestamptz', { name: 'blocked_until', nullable: true })
  blockedUntil: Date | null;

  @Column('timestamptz', { name: 'created_at' })
  createdAt: Date;
}

@Entity('wallets')
export class WalletEntity {
  @PrimaryColumn('uuid', { name: 'wallet_id' })
  id: string;

  @Column('uuid', { name: 'owner_account_id' })
  ownerAccountId: string;

  @Column('text', { name: 'currency' })
  currency: string;
}

@Entity('sessions')
export class SessionEntity {
  @PrimaryColumn('text', { name: 'token_hash' })
  tokenHash: string;

  @Column('uuid', { name: 'account_id' })
  accountId: string;

  @Column('timestamptz', { name: 'expires_at' })
  expiresAt: Date;
}

@Entity('top_ups')
export class TopUpEntity {
  @PrimaryColumn('uuid', { name: 'top_up_id' })
  id: string;

  @Column('uuid', { name: 'wallet_id' })
  walletId: string;

  @Column('uuid', { name: 'cash_agent_id', nullable: true })
  cashAgentId: string | null;

  @Column({ ...MONEY, name: 'amount' })
  amount: Decimal;

  @Column('text', { name: 'method' })
  method: 'SIMULATED_CARD' | 'AGENT_CASH';

  @Column('timestamptz', { name: 'created_at' })
  createdAt: Date;
}

@Entity('fund_holds')
export class FundHoldEntity {
  @PrimaryColumn('uuid', { name: 'hold_id' })
  id: string;

  @Column('uuid', { name: 'payment_id' })
  paymentId: string;

  @Column('uuid', { name: 'wallet_id' })
  walletId: string;

  @Column({ ...MONEY, name: 'amount' })
  amount: Decimal;

  @Column('text', { name: 'status' })
  status: 'ACTIVE' | 'CAPTURED' | 'RELEASED';

  @Column('timestamptz', { name: 'created_at' })
  createdAt: Date;

  @Column('timestamptz', { name: 'resolved_at', nullable: true })
  resolvedAt: Date | null;
}

@Entity('ledger_entries')
export class LedgerEntryEntity {
  @PrimaryColumn('uuid', { name: 'entry_id' })
  id: string;

  @Column('uuid', { name: 'wallet_id' })
  walletId: string;

  @Column('uuid', { name: 'payment_id', nullable: true })
  paymentId: string | null;

  @Column('uuid', { name: 'hold_id', nullable: true })
  holdId: string | null;

  @Column('uuid', { name: 'top_up_id', nullable: true })
  topUpId: string | null;

  @Column('uuid', { name: 'audit_id' })
  auditId: string;

  @Column('text', { name: 'entry_type' })
  type: 'TOP_UP' | 'HOLD' | 'CAPTURE' | 'RELEASE' | 'COMMISSION';

  @Column({ ...MONEY, name: 'available_delta' })
  availableDelta: Decimal;

  @Column({ ...MONEY, name: 'held_delta' })
  heldDelta: Decimal;

  @Column('text', { name: 'reason' })
  reason: string;

  @Column('timestamptz', { name: 'created_at' })
  createdAt: Date;
}

export const ACCOUNTS_WALLET_ENTITIES = [
  AccountEntity,
  WalletEntity,
  SessionEntity,
  TopUpEntity,
  FundHoldEntity,
  LedgerEntryEntity,
];
