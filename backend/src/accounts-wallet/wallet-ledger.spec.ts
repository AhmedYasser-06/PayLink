import { WalletLedgerService } from './wallet-ledger';

describe('WalletLedgerService', () => {
  it('registers a customer with basic verification and zero wallet balance', () => {
    const service = new WalletLedgerService();
    const { account, wallet } = service.registerCustomer('Sara');

    expect(account.verificationLevel).toBe('basic');
    expect(account.isBlocked).toBe(false);
    expect(wallet.currency).toBe('EGP');
    expect(service.getWalletBalance(wallet.id)).toEqual({
      available: '0.00',
      held: '0.00',
      currency: 'EGP',
    });
  });

  it('computes balance from ledger entries using exact decimal arithmetic', () => {
    const service = new WalletLedgerService();
    const { wallet } = service.registerCustomer('Sara');

    service.recordLedgerEntry({
      walletId: wallet.id,
      type: 'top-up',
      amount: '1000.00',
    });
    service.recordLedgerEntry({
      walletId: wallet.id,
      type: 'hold',
      amount: '352.50',
      referenceId: 'pay-1',
    });

    expect(service.getWalletBalance(wallet.id)).toEqual({
      available: '647.50',
      held: '352.50',
      currency: 'EGP',
    });

    service.recordLedgerEntry({
      walletId: wallet.id,
      type: 'release',
      amount: '352.50',
      referenceId: 'pay-1',
    });

    expect(service.getWalletBalance(wallet.id)).toEqual({
      available: '1000.00',
      held: '0.00',
      currency: 'EGP',
    });
  });

  it('rejects entries that would cause negative or over-held balance', () => {
    const service = new WalletLedgerService();
    const { wallet } = service.registerCustomer('Sara');

    service.recordLedgerEntry({
      walletId: wallet.id,
      type: 'top-up',
      amount: '100.00',
    });

    expect(() =>
      service.recordLedgerEntry({
        walletId: wallet.id,
        type: 'hold',
        amount: '150.00',
      }),
    ).toThrow('Insufficient available balance for hold');

    expect(service.getWalletBalance(wallet.id)).toEqual({
      available: '100.00',
      held: '0.00',
      currency: 'EGP',
    });
    expect(service.getLedgerEntries(wallet.id)).toHaveLength(1);
  });

  it('captures held funds cleanly and rejects capture exceeding held balance', () => {
    const ledger = new WalletLedgerService();
    const { wallet } = ledger.registerCustomer('Salma');

    ledger.recordLedgerEntry({
      walletId: wallet.id,
      type: 'top-up',
      amount: '200.00',
    });

    ledger.recordLedgerEntry({
      walletId: wallet.id,
      type: 'hold',
      amount: '120.00',
      referenceId: 'bill-900',
    });

    expect(ledger.getWalletBalance(wallet.id)).toEqual({
      available: '80.00',
      held: '120.00',
      currency: 'EGP',
    });

    expect(() =>
      ledger.recordLedgerEntry({
        walletId: wallet.id,
        type: 'capture',
        amount: '150.00',
        referenceId: 'bill-900',
      }),
    ).toThrow();

    ledger.recordLedgerEntry({
      walletId: wallet.id,
      type: 'capture',
      amount: '120.00',
      referenceId: 'bill-900',
    });

    expect(ledger.getWalletBalance(wallet.id)).toEqual({
      available: '80.00',
      held: '0.00',
      currency: 'EGP',
    });
  });

  it('supports simulated-card and agent-cash top-up flows and validates required details', () => {
    const ledger = new WalletLedgerService();
    const { wallet } = ledger.registerCustomer('Karim');

    expect(() =>
      ledger.topUpWallet({
        walletId: wallet.id,
        amount: '100.00',
        method: 'simulated-card',
      }),
    ).toThrow('Simulated card requires a 4-digit cardLast4 or cardReference');

    expect(() =>
      ledger.topUpWallet({
        walletId: wallet.id,
        amount: '100.00',
        method: 'agent-cash',
      }),
    ).toThrow('Agent cash top-up requires a valid agentId');

    const cardTopUp = ledger.topUpWallet({
      walletId: wallet.id,
      amount: '250.00',
      method: 'simulated-card',
      cardLast4: '4242',
    });
    expect(cardTopUp.entry.type).toBe('top-up');
    expect(cardTopUp.balance).toEqual({
      available: '250.00',
      held: '0.00',
      currency: 'EGP',
    });

    const agentTopUp = ledger.topUpWallet({
      walletId: wallet.id,
      amount: '150.50',
      method: 'agent-cash',
      agentId: 'agent-10',
    });
    expect(agentTopUp.entry.type).toBe('top-up');
    expect(agentTopUp.balance).toEqual({
      available: '400.50',
      held: '0.00',
      currency: 'EGP',
    });
  });
});