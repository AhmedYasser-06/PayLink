import { BadRequestException } from '@nestjs/common';
import { existsSync } from 'node:fs';
import { AuditService } from '../audit/audit.service';
import { SettingsController } from './settings.controller';
import { BUSINESS_RULES_FILE, SettingsService } from './settings.service';

describe('SettingsService', () => {
  let audit: AuditService;
  let settings: SettingsService;

  beforeEach(() => {
    audit = new AuditService();
    settings = new SettingsService(audit);
  });

  it('loads the brief values from backend/config/business-rules.json', () => {
    expect(existsSync(BUSINESS_RULES_FILE)).toBe(true);
    expect(settings.get('dailyLimitBasic')).toBe('5000.00');
    expect(settings.get('dailyLimitVerified')).toBe('30000.00');
    expect(settings.get('electricityFee')).toBe('2.50');
    expect(settings.get('mobileTopUpFeeRate')).toBe('0.015');
    expect(settings.get('agentCommissionRate')).toBe('0.40');
    expect(settings.get('velocityBlockSeconds')).toBe(600);
    expect(settings.get('unknownRequeryDelaysSeconds')).toEqual([60, 300, 900]);
    expect(settings.get('notificationMaxRetries')).toBe(3);
    expect(settings.get('promotion')).toEqual({ billerId: null, start: null, end: null });
  });

  it('applies a change immediately and writes an audit record with old and new value', () => {
    settings.set('waterFee', '3.00', 'admin-7');

    expect(settings.get('waterFee')).toBe('3.00');
    expect(settings.getAll().waterFee).toBe('3.00');
    const [rec] = audit.findByEntityId('waterFee');
    expect(rec).toMatchObject({ actor: 'admin-7', action: 'settings.updated', entityType: 'setting' });
    expect(rec.reason).toContain('"2.50"');
    expect(rec.reason).toContain('"3.00"');
  });

  it('rejects an unknown key without auditing', () => {
    expect(() => settings.set('maxBananas', '1.00', 'admin')).toThrow('Unknown setting: maxBananas');
    expect(() => settings.set('__proto__', {}, 'admin')).toThrow('Unknown setting');
    expect(audit.findAll()).toHaveLength(0);
  });

  it.each([
    ['electricityFee', 2.5],
    ['electricityFee', '-1.00'],
    ['electricityFee', '2.555'],
    ['electricityFee', 'abc'],
    ['mobileTopUpFeeRate', '1.5'],
    ['mobileTopUpFeeRate', '-0.01'],
    ['velocityMaxPayments', '5'],
    ['velocityMaxPayments', -1],
    ['velocityMaxPayments', 1.5],
    ['unknownRequeryDelaysSeconds', []],
    ['unknownRequeryDelaysSeconds', [60, '300']],
    ['promotion', null],
    ['promotion', { billerId: 'b-1' }],
    ['promotion', { billerId: 'b-1', start: 'not-a-date', end: null }],
    ['promotion', { billerId: 'b-1', start: '2026-12-31T00:00:00Z', end: '2026-12-01T00:00:00Z' }],
  ])('rejects invalid %s = %j and keeps the old value', (key, value) => {
    const before = settings.getAll();
    expect(() => settings.set(key, value, 'admin')).toThrow(/Invalid value/);
    expect(settings.getAll()).toEqual(before);
    expect(audit.findAll()).toHaveLength(0);
  });

  it('accepts a valid promotion window and rate', () => {
    const promo = { billerId: 'biller-elec', start: '2026-12-01T00:00:00Z', end: '2026-12-31T23:59:59Z' };
    settings.set('promotion', promo, 'admin');
    settings.set('agentCommissionRate', '0.5', 'admin');
    expect(settings.get('promotion')).toEqual(promo);
    expect(settings.get('agentCommissionRate')).toBe('0.5');
    expect(audit.findAll()).toHaveLength(2);
  });

  it('returns copies so callers cannot mutate settings', () => {
    settings.get('unknownRequeryDelaysSeconds').push(1);
    settings.getAll().promotion.billerId = 'hacked';
    expect(settings.get('unknownRequeryDelaysSeconds')).toEqual([60, 300, 900]);
    expect(settings.get('promotion').billerId).toBeNull();
  });
});

describe('SettingsController', () => {
  let audit: AuditService;
  let controller: SettingsController;

  beforeEach(() => {
    audit = new AuditService();
    controller = new SettingsController(new SettingsService(audit));
  });

  it('uses x-actor-id, defaulting to admin', () => {
    expect(controller.update('waterFee', { value: '3.00' }, 'ops-1')).toEqual({ key: 'waterFee', value: '3.00' });
    controller.update('waterFee', { value: '3.50' });
    expect(audit.findAll().map((r) => r.actor)).toEqual(['ops-1', 'admin']);
    expect(controller.getAll().waterFee).toBe('3.50');
  });

  it('returns 400 for unknown keys, bad values and missing body', () => {
    expect(() => controller.update('nope', { value: '1.00' })).toThrow(BadRequestException);
    expect(() => controller.update('waterFee', { value: '-1' })).toThrow(BadRequestException);
    expect(() => controller.update('waterFee', {})).toThrow(BadRequestException);
    expect(() => controller.update('waterFee', undefined)).toThrow(BadRequestException);
  });
});
