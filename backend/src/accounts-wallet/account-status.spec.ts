import { AccountStatusService } from './account-status';
import { WalletLedgerService } from './wallet-ledger';

describe('AccountStatusService', () => {
  it('upgrades a basic account to verified only when called by admin', () => {
    const walletLedger = new WalletLedgerService();
    const statusService = new AccountStatusService(walletLedger);
    const { account } = walletLedger.registerCustomer('Omar');

    expect(() =>
      statusService.upgradeToVerified({
        accountId: account.id,
        actorRole: 'support',
      }),
    ).toThrow('Only admin can verify customer accounts');

    const upgraded = statusService.upgradeToVerified({
      accountId: account.id,
      actorRole: 'admin',
      reason: 'ID verified',
      nowIso: '2026-12-12T10:00:00.000Z',
    });

    expect(upgraded.verificationLevel).toBe('verified');
    expect(statusService.getAuditEvents(account.id)).toHaveLength(1);
  });

  it('blocks and unblocks accounts with reason and respects temporary block duration', () => {
    const walletLedger = new WalletLedgerService();
    const statusService = new AccountStatusService(walletLedger);
    const { account } = walletLedger.registerCustomer('Mona');

    const startTime = '2026-12-12T10:00:00.000Z';
    const tenMinutesLater = '2026-12-12T10:10:00.000Z';
    const fiveMinutesLater = '2026-12-12T10:05:00.000Z';

    statusService.blockAccount({
      accountId: account.id,
      actorRole: 'support',
      reason: 'Too many rapid payment attempts',
      blockedUntil: tenMinutesLater,
      nowIso: startTime,
    });

    expect(statusService.isCurrentlyBlocked(account, fiveMinutesLater)).toBe(true);

    expect(() =>
      statusService.unblockAccount({
        accountId: account.id,
        actorRole: 'support',
        nowIso: fiveMinutesLater,
      }),
    ).toThrow('Temporary block is still active');

    const unblocked = statusService.unblockAccount({
      accountId: account.id,
      actorRole: 'support',
      reason: 'Cooldown finished',
      nowIso: tenMinutesLater,
    });

    expect(unblocked.isBlocked).toBe(false);
    expect(statusService.isCurrentlyBlocked(unblocked, tenMinutesLater)).toBe(false);
  });

  it('authenticates active accounts with credentials and rejects invalid credentials or blocked accounts', () => {
    const walletLedger = new WalletLedgerService();
    const statusService = new AccountStatusService(walletLedger);
    const { account } = walletLedger.registerCustomer('Laila');

    statusService.setCredentials({
      accountId: account.id,
      email: 'laila@example.com',
      passcode: '1234',
    });

    const session = statusService.login({
      identifier: 'laila@example.com',
      passcode: '1234',
      nowIso: '2026-12-12T11:00:00.000Z',
    });

    expect(session.accountId).toBe(account.id);
    expect(session.role).toBe('customer');
    expect(session.verificationLevel).toBe('basic');

    expect(() =>
      statusService.login({
        identifier: account.id,
        passcode: 'wrong',
        nowIso: '2026-12-12T11:01:00.000Z',
      }),
    ).toThrow('Invalid credentials');

    statusService.blockAccount({
      accountId: account.id,
      actorRole: 'support',
      reason: 'Suspicious login attempt',
      nowIso: '2026-12-12T11:02:00.000Z',
    });

    expect(() =>
      statusService.login({
        identifier: 'laila@example.com',
        passcode: '1234',
        nowIso: '2026-12-12T11:03:00.000Z',
      }),
    ).toThrow('Account is currently blocked');
  });
});