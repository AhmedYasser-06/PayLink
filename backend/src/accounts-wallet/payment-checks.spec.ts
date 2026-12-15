import { AccountStatusService } from './account-status';
import { PaymentFraudPipeline } from './payment-checks';
import { WalletLedgerService } from './wallet-ledger';

describe('PaymentFraudPipeline', () => {
  it('enforces single transaction limits and daily limits based on verification level', () => {
    const ledger = new WalletLedgerService();
    const status = new AccountStatusService(ledger);
    const pipeline = new PaymentFraudPipeline(ledger, status);

    const { account, wallet } = ledger.registerCustomer('Youssef');

    // Below minimum (5.00 EGP)
    const tooSmall = pipeline.evaluate({
      payerAccount: account,
      payerWallet: wallet,
      billAmount: '4.50',
      serviceFee: '1.00',
      nowIso: '2026-12-12T12:00:00.000Z',
    });
    expect(tooSmall.allowed).toBe(false);
    expect(tooSmall.sourceWalletId).toBe(wallet.id);

    // Basic daily limit is 5,000.00 EGP (bill + fee)
    const overBasicDaily = pipeline.evaluate({
      payerAccount: account,
      payerWallet: wallet,
      billAmount: '4995.00',
      serviceFee: '10.00',
      nowIso: '2026-12-12T12:01:00.000Z',
    });
    expect(overBasicDaily.allowed).toBe(false);
    expect(overBasicDaily.reason).toBe('Daily spend limit exceeded');
    expect(overBasicDaily.sourceWalletId).toBe(wallet.id);

    // Upgrade to verified -> daily limit becomes 30,000.00 EGP
    status.upgradeToVerified({
      accountId: account.id,
      actorRole: 'admin',
      nowIso: '2026-12-12T12:02:00.000Z',
    });

    const allowedForVerified = pipeline.evaluate({
      payerAccount: account,
      payerWallet: wallet,
      billAmount: '4995.00',
      serviceFee: '10.00',
      nowIso: '2026-12-12T12:03:00.000Z',
    });
    expect(allowedForVerified.allowed).toBe(true);
    expect(allowedForVerified.dailySpendAfter).toBe('5005.00');
    expect(allowedForVerified.sourceWalletId).toBe(wallet.id);
  });

  it('blocks account for 10 minutes when more than 5 attempts occur within 60 seconds', () => {
    const ledger = new WalletLedgerService();
    const status = new AccountStatusService(ledger);
    const pipeline = new PaymentFraudPipeline(ledger, status);

    const { account, wallet } = ledger.registerCustomer('Nadia');
    const baseTime = new Date('2026-12-12T14:00:00.000Z').getTime();

    for (let i = 0; i < 5; i += 1) {
      const res = pipeline.evaluate({
        payerAccount: account,
        payerWallet: wallet,
        billAmount: '100.00',
        serviceFee: '2.00',
        nowIso: new Date(baseTime + i * 5_000).toISOString(),
      });
      expect(res.allowed).toBe(true);
      expect(res.sourceWalletId).toBe(wallet.id);
    }

    // 6th attempt within 60s triggers 10-minute temporary block
    const sixth = pipeline.evaluate({
      payerAccount: account,
      payerWallet: wallet,
      billAmount: '100.00',
      serviceFee: '2.00',
      nowIso: new Date(baseTime + 25_000).toISOString(),
    });
    expect(sixth.allowed).toBe(false);
    expect(sixth.sourceWalletId).toBe(wallet.id);
    expect(sixth.blockedUntil).toBe(new Date(baseTime + 25_000 + 10 * 60 * 1000).toISOString());
    expect(status.isCurrentlyBlocked(account, new Date(baseTime + 30_000).toISOString())).toBe(true);
  });

  it('accepts exact 10,000.00 EGP single bill, rejects above 10,000.00 EGP, and rejects already-blocked accounts', () => {
    const ledger = new WalletLedgerService();
    const status = new AccountStatusService(ledger);
    const pipeline = new PaymentFraudPipeline(ledger, status);

    const { account, wallet } = ledger.registerCustomer('Tarek');
    status.upgradeToVerified({
      accountId: account.id,
      actorRole: 'admin',
      nowIso: '2026-12-12T15:00:00.000Z',
    });

    // Exact maximum single bill amount: 10,000.00 EGP
    const exactMax = pipeline.evaluate({
      payerAccount: account,
      payerWallet: wallet,
      billAmount: '10000.00',
      serviceFee: '0.00',
      nowIso: '2026-12-12T15:01:00.000Z',
    });
    expect(exactMax.allowed).toBe(true);
    expect(exactMax.sourceWalletId).toBe(wallet.id);

    // Above maximum single bill amount: 10,000.01 EGP
    const aboveMax = pipeline.evaluate({
      payerAccount: account,
      payerWallet: wallet,
      billAmount: '10000.01',
      serviceFee: '0.00',
      nowIso: '2026-12-12T15:02:00.000Z',
    });
    expect(aboveMax.allowed).toBe(false);
    expect(aboveMax.reason).toBe('Bill amount must be between 5.00 and 10000.00 EGP');
    expect(aboveMax.sourceWalletId).toBe(wallet.id);

    // Already-blocked account is rejected immediately
    status.blockAccount({
      accountId: account.id,
      actorRole: 'support',
      reason: 'Manual compliance hold',
      nowIso: '2026-12-12T15:03:00.000Z',
    });

    const blockedCheck = pipeline.evaluate({
      payerAccount: account,
      payerWallet: wallet,
      billAmount: '100.00',
      serviceFee: '0.00',
      nowIso: '2026-12-12T15:04:00.000Z',
    });
    expect(blockedCheck.allowed).toBe(false);
    expect(blockedCheck.reason).toBe('Manual compliance hold');
    expect(blockedCheck.sourceWalletId).toBe(wallet.id);
  });
});