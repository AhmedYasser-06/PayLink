import { LedgerEntry } from './accounts-wallet.types';
import { WalletLedgerService } from './wallet-ledger';

export class WalletConcurrencyGuard {
  private readonly queues = new Map<string, Promise<unknown>>();

  constructor(private readonly walletLedger: WalletLedgerService) {}

  runExclusive<T>(walletId: string, task: () => T | Promise<T>): Promise<T> {
    const previous = this.queues.get(walletId) ?? Promise.resolve();

    const next = previous
      .catch(() => undefined)
      .then(() => task());

    const tracked = next.catch(() => undefined);
    this.queues.set(walletId, tracked);

    return next.finally(() => {
      if (this.queues.get(walletId) === tracked) {
        this.queues.delete(walletId);
      }
    });
  }

  reserveWithHold(params: {
    walletId: string;
    amount: string;
    referenceId?: string;
    description?: string;
  }): Promise<LedgerEntry> {
    return this.runExclusive(params.walletId, () =>
      this.walletLedger.recordLedgerEntry({
        walletId: params.walletId,
        type: 'hold',
        amount: params.amount,
        referenceId: params.referenceId,
      }),
    );
  }
}