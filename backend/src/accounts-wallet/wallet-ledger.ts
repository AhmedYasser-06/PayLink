import {
  Account,
  LedgerEntry,
  LedgerEntryType,
  TopUpMethod,
  TopUpResult,
  Wallet,
  WalletBalance,
} from './accounts-wallet.types';

function parseDecimalToCents(amount: string): number {
  const normalized = amount.trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) {
    throw new Error(`Invalid decimal amount: ${amount}`);
  }

  const isNegative = normalized.startsWith('-');
  const unsigned = isNegative ? normalized.slice(1) : normalized;
  const [wholePart, fracPart = ''] = unsigned.split('.');
  const paddedFrac = fracPart.padEnd(2, '0');
  const cents = Number(wholePart) * 100 + Number(paddedFrac);

  if (!Number.isSafeInteger(cents)) {
    throw new Error(`Amount out of safe range: ${amount}`);
  }

  return isNegative ? -cents : cents;
}

function formatCentsToDecimal(cents: number): string {
  const isNegative = cents < 0;
  const absCents = Math.abs(cents);
  const whole = Math.floor(absCents / 100);
  const rem = absCents % 100;
  const sign = isNegative ? '-' : '';
  return `${sign}${whole}.${String(rem).padStart(2, '0')}`;
}

export class WalletLedgerService {
  private readonly accounts = new Map<string, Account>();
  private readonly wallets = new Map<string, Wallet>();
  private readonly ledgerEntries: LedgerEntry[] = [];
  private seq = 1;

  // Optional hook called for every accepted ledger entry (used for the audit log, FR-25).
  constructor(private readonly onEntry?: (entry: LedgerEntry) => void) {}

  private nextId(prefix: string): string {
    const id = `${prefix}-${this.seq}`;
    this.seq += 1;
    return id;
  }

  registerCustomer(name: string): { account: Account; wallet: Wallet } {
    const cleanName = name.trim();
    if (!cleanName) {
      throw new Error('Customer name is required');
    }

    const account: Account = {
      id: this.nextId('acc'),
      name: cleanName,
      role: 'customer',
      verificationLevel: 'basic',
      isBlocked: false,
    };

    const wallet: Wallet = {
      id: this.nextId('wal'),
      ownerAccountId: account.id,
      currency: 'EGP',
    };

    this.accounts.set(account.id, account);
    this.wallets.set(wallet.id, wallet);

    return { account, wallet };
  }

  getAccount(accountId: string): Account | undefined {
    return this.accounts.get(accountId);
  }

  findAccountByIdentifier(identifier: string): Account | undefined {
    const clean = identifier.trim();
    if (!clean) {
      return undefined;
    }

    const byId = this.accounts.get(clean);
    if (byId) {
      return byId;
    }

    const lowerEmail = clean.toLowerCase();
    for (const acc of this.accounts.values()) {
      if (acc.email && acc.email.toLowerCase() === lowerEmail) {
        return acc;
      }
    }

    return undefined;
  }

  getWallet(walletId: string): Wallet | undefined {
    return this.wallets.get(walletId);
  }

  getLedgerEntries(walletId: string): LedgerEntry[] {
    return this.ledgerEntries.filter((entry) => entry.walletId === walletId);
  }

  getWalletBalance(walletId: string): WalletBalance {
    if (!this.wallets.has(walletId)) {
      throw new Error(`Wallet not found: ${walletId}`);
    }

    let availableCents = 0;
    let heldCents = 0;

    for (const entry of this.ledgerEntries) {
      if (entry.walletId !== walletId) {
        continue;
      }

      const amountCents = parseDecimalToCents(entry.amount);
      if (amountCents <= 0) {
        throw new Error(`Ledger entry amount must be positive: ${entry.amount}`);
      }

      switch (entry.type) {
          case 'top-up':
          case 'commission':
            availableCents += amountCents;
            break;
          case 'hold':
            if (availableCents < amountCents) {
              throw new Error('Insufficient available balance for hold');
            }
            availableCents -= amountCents;
            heldCents += amountCents;
            break;
          case 'capture':
            if (heldCents < amountCents) {
              throw new Error('Insufficient held balance for capture');
            }
            heldCents -= amountCents;
            break;
          case 'release':
          case 'refund':
            if (heldCents < amountCents) {
              throw new Error('Insufficient held balance to release or refund');
            }
            heldCents -= amountCents;
            availableCents += amountCents;
            break;
        }

      if (availableCents < 0 || heldCents < 0) {
        throw new Error('Balance cannot be negative');
      }
    }

    return {
      available: formatCentsToDecimal(availableCents),
      held: formatCentsToDecimal(heldCents),
      currency: 'EGP',
    };
  }

  recordLedgerEntry(params: {
    walletId: string;
    type: LedgerEntryType;
    amount: string;
    referenceId?: string;
    createdAt?: string;
  }): LedgerEntry {
    if (!this.wallets.has(params.walletId)) {
      throw new Error(`Wallet not found: ${params.walletId}`);
    }

    const amountCents = parseDecimalToCents(params.amount);
    if (amountCents <= 0) {
      throw new Error('Amount must be greater than zero');
    }

    const candidateEntry: LedgerEntry = {
      id: this.nextId('led'),
      walletId: params.walletId,
      type: params.type,
      amount: formatCentsToDecimal(amountCents),
      referenceId: params.referenceId,
      createdAt: params.createdAt ?? new Date().toISOString(),
    };

    // Preview balance calculation with the new entry before appending
    const currentEntries = this.ledgerEntries.slice();
    this.ledgerEntries.push(candidateEntry);
    try {
      this.getWalletBalance(params.walletId);
      this.onEntry?.(candidateEntry);
    } catch (err) {
      this.ledgerEntries.length = 0;
      this.ledgerEntries.push(...currentEntries);
      throw err;
    }

    return candidateEntry;
  }

  topUpWallet(params: {
    walletId: string;
    amount: string;
    method: TopUpMethod;
    cardLast4?: string;
    cardReference?: string;
    agentId?: string;
    referenceId?: string;
    createdAt?: string;
  }): TopUpResult {
    if (!this.wallets.has(params.walletId)) {
      throw new Error(`Wallet not found: ${params.walletId}`);
    }

    let resolvedReference = params.referenceId?.trim();

    if (params.method === 'simulated-card') {
      const cleanLast4 = params.cardLast4?.trim();
      const cleanCardRef = params.cardReference?.trim();
      const hasValidLast4 = cleanLast4 !== undefined && /^\d{4}$/.test(cleanLast4);

      if (!hasValidLast4 && !cleanCardRef) {
        throw new Error('Simulated card requires a 4-digit cardLast4 or cardReference');
      }

      resolvedReference =
        resolvedReference ||
        `card:${cleanCardRef || `xxxx-${cleanLast4}`}`;
    } else if (params.method === 'agent-cash') {
      const cleanAgentId = params.agentId?.trim();
      if (!cleanAgentId) {
        throw new Error('Agent cash top-up requires a valid agentId');
      }

      resolvedReference = resolvedReference || `agent-cash:${cleanAgentId}`;
    } else {
      throw new Error(`Unsupported top-up method: ${String(params.method)}`);
    }

    const entry = this.recordLedgerEntry({
      walletId: params.walletId,
      type: 'top-up',
      amount: params.amount,
      referenceId: resolvedReference,
      createdAt: params.createdAt,
    });

    const balance = this.getWalletBalance(params.walletId);

    return {
      method: params.method,
      entry,
      balance,
    };
  }
}