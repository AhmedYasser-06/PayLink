import { WalletLedgerService } from '../accounts-wallet/wallet-ledger';
import { AuditService } from './audit.service';
import { ledgerAuditHook } from './ledger-audit';

describe('ledger audit hook (FR-25)', () => {
  function setup() {
    const audit = new AuditService();
    const ledger = new WalletLedgerService(ledgerAuditHook(audit));
    const { wallet } = ledger.registerCustomer('Sara');
    return { audit, ledger, wallet };
  }

  it('writes one audit record for every money movement', () => {
    const { audit, ledger, wallet } = setup();

    ledger.recordLedgerEntry({ walletId: wallet.id, type: 'top-up', amount: '1000.00' });
    ledger.recordLedgerEntry({ walletId: wallet.id, type: 'hold', amount: '352.50', referenceId: 'pay-1' });
    ledger.recordLedgerEntry({ walletId: wallet.id, type: 'capture', amount: '352.50', referenceId: 'pay-1' });

    const records = audit.findByActor(`wallet:${wallet.id}`);
    expect(records.map((r) => r.action)).toEqual(['ledger.top-up', 'ledger.hold', 'ledger.capture']);
    expect(records[1]?.reason).toBe('hold 352.50 EGP (ref pay-1)');
  });

  it('writes no audit record when the ledger rejects the entry', () => {
    const { audit, ledger, wallet } = setup();

    expect(() =>
      ledger.recordLedgerEntry({ walletId: wallet.id, type: 'hold', amount: '50.00' }),
    ).toThrow();

    expect(audit.findByActor(`wallet:${wallet.id}`)).toHaveLength(0);
  });

  it('rolls the entry back when the audit write fails, so no movement is unaudited', () => {
    const ledger = new WalletLedgerService(() => {
      throw new Error('audit down');
    });
    const { wallet } = ledger.registerCustomer('Sara');

    expect(() =>
      ledger.recordLedgerEntry({ walletId: wallet.id, type: 'top-up', amount: '100.00' }),
    ).toThrow('audit down');
    expect(ledger.getWalletBalance(wallet.id).available).toBe('0.00');
  });
});
