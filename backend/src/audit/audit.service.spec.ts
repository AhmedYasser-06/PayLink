import { AuditController } from './audit.controller';
import { AuditService } from './audit.service';

describe('AuditService', () => {
  let audit: AuditService;

  beforeEach(() => {
    audit = new AuditService();
  });

  it('appends records with id and ISO timestamp', () => {
    const rec = audit.record({
      actor: 'cust-1',
      action: 'wallet.top-up',
      entityType: 'wallet',
      entityId: 'wal-1',
      reason: 'card top-up 100.00 EGP',
    });

    expect(rec.id).toBe('aud-1');
    expect(new Date(rec.at).toISOString()).toBe(rec.at);
    expect(audit.findAll()).toEqual([rec]);
  });

  it('records are immutable and the log cannot be altered from outside', () => {
    const rec = audit.record({ actor: 'a', action: 'x', entityType: 't', entityId: 'e', reason: 'r' });

    expect(() => {
      (rec as { reason: string }).reason = 'changed';
    }).toThrow(TypeError);
    audit.findAll().pop();
    expect(audit.findAll()).toHaveLength(1);
    expect(Object.getOwnPropertyNames(AuditService.prototype).sort()).toEqual(
      ['constructor', 'findAll', 'findByActor', 'findByEntityId', 'record'],
    );
  });

  it('rejects records missing who or why', () => {
    expect(() => audit.record({ actor: ' ', action: 'x', entityType: 't', entityId: 'e', reason: 'r' })).toThrow(
      'Audit actor is required',
    );
    expect(() => audit.record({ actor: 'a', action: 'x', entityType: 't', entityId: 'e', reason: '' })).toThrow(
      'Audit reason is required',
    );
  });

  it('queries by entityId and by actor', () => {
    audit.record({ actor: 'admin', action: 'settings.updated', entityType: 'setting', entityId: 'waterFee', reason: 'r' });
    audit.record({ actor: 'cust-1', action: 'payment.hold', entityType: 'payment', entityId: 'pay-1', reason: 'r' });
    audit.record({ actor: 'admin', action: 'payment.refund', entityType: 'payment', entityId: 'pay-1', reason: 'r' });

    expect(audit.findByEntityId('pay-1').map((r) => r.id)).toEqual(['aud-2', 'aud-3']);
    expect(audit.findByActor('admin').map((r) => r.id)).toEqual(['aud-1', 'aud-3']);

    const controller = new AuditController(audit);
    expect(controller.list('pay-1')).toHaveLength(2);
    expect(controller.list(undefined, 'cust-1')).toHaveLength(1);
    expect(controller.list()).toHaveLength(3);
  });
});
