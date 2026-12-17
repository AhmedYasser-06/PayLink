import type { LedgerEntry } from '../accounts-wallet/accounts-wallet.types';
import type { AuditService } from './audit.service';

// Hook for WalletLedgerService: every ledger entry (top-up, hold, capture, release, refund,
// commission) becomes an audit record. The ledger entry id keeps the two traceable.
export function ledgerAuditHook(audit: AuditService): (entry: LedgerEntry) => void {
  return (entry) => {
    audit.record({
      actor: `wallet:${entry.walletId}`,
      action: `ledger.${entry.type}`,
      entityType: 'ledger-entry',
      entityId: entry.id,
      reason: `${entry.type} ${entry.amount} EGP${entry.referenceId ? ` (ref ${entry.referenceId})` : ''}`,
    });
  };
}
