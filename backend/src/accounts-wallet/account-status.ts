import { Account, AccountRole, AuthSession } from './accounts-wallet.types';
import { WalletLedgerService } from './wallet-ledger';

export interface AccountAuditEvent {
  id: string;
  accountId: string;
  actorRole: AccountRole;
  action: 'upgrade-to-verified' | 'block' | 'unblock';
  reason?: string;
  blockedUntil?: string;
  createdAt: string;
}

export class AccountStatusService {
  private readonly auditEvents: AccountAuditEvent[] = [];
  private seq = 1;

  constructor(private readonly walletLedger: WalletLedgerService) {}

  private nextAuditId(): string {
    const id = `aud-${this.seq}`;
    this.seq += 1;
    return id;
  }

  getAuditEvents(accountId?: string): AccountAuditEvent[] {
    if (!accountId) {
      return [...this.auditEvents];
    }
    return this.auditEvents.filter((event) => event.accountId === accountId);
  }

  isCurrentlyBlocked(account: Account, nowIso: string = new Date().toISOString()): boolean {
    if (!account.isBlocked) {
      return false;
    }
    if (!account.blockedUntil) {
      return true;
    }
    return new Date(account.blockedUntil).getTime() > new Date(nowIso).getTime();
  }

  upgradeToVerified(params: {
    accountId: string;
    actorRole: AccountRole;
    reason?: string;
    nowIso?: string;
  }): Account {
    if (params.actorRole !== 'admin') {
      throw new Error('Only admin can verify customer accounts');
    }

    const account = this.walletLedger.getAccount(params.accountId);
    if (!account) {
      throw new Error(`Account not found: ${params.accountId}`);
    }

    const nowIso = params.nowIso ?? new Date().toISOString();
    if (this.isCurrentlyBlocked(account, nowIso)) {
      throw new Error('Cannot verify a blocked account');
    }

    account.verificationLevel = 'verified';

    this.auditEvents.push({
      id: this.nextAuditId(),
      accountId: account.id,
      actorRole: params.actorRole,
      action: 'upgrade-to-verified',
      reason: params.reason,
      createdAt: nowIso,
    });

    return account;
  }

  blockAccount(params: {
    accountId: string;
    actorRole: AccountRole;
    reason: string;
    blockedUntil?: string;
    nowIso?: string;
  }): Account {
    if (params.actorRole !== 'support' && params.actorRole !== 'admin') {
      throw new Error('Only support or admin can block accounts');
    }

    const cleanReason = params.reason.trim();
    if (!cleanReason) {
      throw new Error('Block reason is required');
    }

    const account = this.walletLedger.getAccount(params.accountId);
    if (!account) {
      throw new Error(`Account not found: ${params.accountId}`);
    }

    const nowIso = params.nowIso ?? new Date().toISOString();
    account.isBlocked = true;
    account.blockReason = cleanReason;
    account.blockedUntil = params.blockedUntil;

    this.auditEvents.push({
      id: this.nextAuditId(),
      accountId: account.id,
      actorRole: params.actorRole,
      action: 'block',
      reason: cleanReason,
      blockedUntil: params.blockedUntil,
      createdAt: nowIso,
    });

    return account;
  }

  unblockAccount(params: {
    accountId: string;
    actorRole: AccountRole;
    reason?: string;
    nowIso?: string;
  }): Account {
    if (params.actorRole !== 'support' && params.actorRole !== 'admin') {
      throw new Error('Only support or admin can unblock accounts');
    }

    const account = this.walletLedger.getAccount(params.accountId);
    if (!account) {
      throw new Error(`Account not found: ${params.accountId}`);
    }

    const nowIso = params.nowIso ?? new Date().toISOString();
    if (account.blockedUntil && new Date(account.blockedUntil).getTime() > new Date(nowIso).getTime()) {
      throw new Error('Temporary block is still active');
    }

    account.isBlocked = false;
    account.blockedUntil = undefined;
    account.blockReason = undefined;

    this.auditEvents.push({
      id: this.nextAuditId(),
      accountId: account.id,
      actorRole: params.actorRole,
      action: 'unblock',
      reason: params.reason,
      createdAt: nowIso,
    });

    return account;
  }

  setCredentials(params: {
    accountId: string;
    email?: string;
    passcode?: string;
  }): Account {
    const account = this.walletLedger.getAccount(params.accountId);
    if (!account) {
      throw new Error(`Account not found: ${params.accountId}`);
    }

    if (params.email !== undefined) {
      const normalizedEmail = params.email.trim().toLowerCase();
      account.email = normalizedEmail || undefined;
    }

    if (params.passcode !== undefined) {
      if (!params.passcode.trim()) {
        throw new Error('Passcode cannot be empty');
      }
      account.passcode = params.passcode;
    }

    return account;
  }

  login(params: {
    identifier: string;
    passcode?: string;
    nowIso?: string;
  }): AuthSession {
    const cleanIdentifier = params.identifier.trim();
    if (!cleanIdentifier) {
      throw new Error('Identifier is required to login');
    }

    const account = this.walletLedger.findAccountByIdentifier(cleanIdentifier);
    if (!account) {
      throw new Error(`Account not found: ${cleanIdentifier}`);
    }

    const nowIso = params.nowIso ?? new Date().toISOString();
    if (this.isCurrentlyBlocked(account, nowIso)) {
      throw new Error('Account is currently blocked');
    }

    if (account.passcode !== undefined && account.passcode !== params.passcode) {
      throw new Error('Invalid credentials');
    }

    const sessionId = `sess-${this.seq}-${account.id}`;
    this.seq += 1;

    return {
      sessionId,
      accountId: account.id,
      role: account.role,
      verificationLevel: account.verificationLevel,
      loggedInAt: nowIso,
    };
  }
}