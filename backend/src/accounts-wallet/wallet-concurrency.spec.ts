import { WalletConcurrencyGuard } from './wallet-concurrency';
import { WalletLedgerService } from './wallet-ledger';

describe('Concurrent wallet reservations (TDD)', () => {
  it('allows only one of two concurrent holds when combined amount exceeds available balance', async () => {
    const ledger = new WalletLedgerService();
    const guard = new WalletConcurrencyGuard(ledger);
    const { wallet } = ledger.registerCustomer('Hana');

    ledger.recordLedgerEntry({
      walletId: wallet.id,
      type: 'top-up',
      amount: '100.00',
    });

    const [firstResult, secondResult] = await Promise.allSettled([
      guard.reserveWithHold({
        walletId: wallet.id,
        amount: '70.00',
        referenceId: 'res-1',
      }),
      guard.reserveWithHold({
        walletId: wallet.id,
        amount: '70.00',
        referenceId: 'res-2',
      }),
    ]);

    const fulfilled = [firstResult, secondResult].filter((r) => r.status === 'fulfilled');
    const rejected = [firstResult, secondResult].filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    expect(ledger.getWalletBalance(wallet.id)).toEqual({
      available: '30.00',
      held: '70.00',
      currency: 'EGP',
    });
  });
});