export type VerificationLevel = 'basic' | 'verified';

export type AccountRole = 'customer' | 'agent' | 'support' | 'admin';

export type LedgerEntryType =
  | 'top-up'
  | 'hold'
  | 'capture'
  | 'release'
  | 'refund'
  | 'commission';

export type TopUpMethod = 'simulated-card' | 'agent-cash';

export interface Account {
  id: string;
  name: string;
  email?: string;
  passcode?: string;
  role: AccountRole;
  verificationLevel: VerificationLevel;
  isBlocked: boolean;
  blockedUntil?: string;
  blockReason?: string;
}

export interface Wallet {
  id: string;
  ownerAccountId: string;
  currency: 'EGP';
}

export interface LedgerEntry {
  id: string;
  walletId: string;
  type: LedgerEntryType;
  amount: string; // exact decimal string (e.g., "352.50") to avoid floating-point issues
  referenceId?: string;
  createdAt: string;
}

export interface WalletBalance {
  available: string;
  held: string;
  currency: 'EGP';
}

export interface AuthSession {
  sessionId: string;
  accountId: string;
  role: AccountRole;
  verificationLevel: VerificationLevel;
  loggedInAt: string;
}

export interface TopUpResult {
  method: TopUpMethod;
  entry: LedgerEntry;
  balance: WalletBalance;
}