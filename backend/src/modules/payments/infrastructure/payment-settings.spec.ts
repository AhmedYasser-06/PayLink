import { Decimal } from 'decimal.js';
import { AuditService } from '../../../audit/audit.service';
import { SettingsService } from '../../../settings/settings.service';
import { PaymentSettings } from './payment-settings';

describe('PaymentSettings', () => {
  let settings: SettingsService;
  let payments: PaymentSettings;

  beforeEach(() => {
    settings = new SettingsService(new AuditService());
    payments = new PaymentSettings(settings);
  });

  it('reads the approved values from the shared settings', async () => {
    expect(await payments.getPaymentSettings()).toEqual({
      commissionRate: new Decimal('0.4'),
      callbackTimeoutMinutes: 15,
      billerTimeoutSeconds: 10,
      statusQueryMinutes: [1, 5, 15],
    });
  });

  it('applies a change immediately', async () => {
    settings.set('agentCommissionRate', '0.25', 'admin');
    const { commissionRate } = await payments.getPaymentSettings();
    expect(commissionRate.toString()).toBe('0.25');
  });

  // SettingsService accepts all of these.
  it.each<[string, unknown]>([
    ['billerTimeoutSeconds', 0],
    ['billerTimeoutSeconds', 3_000_000],
    ['unknownRequeryDelaysSeconds', [300, 60]],
    ['unknownRequeryDelaysSeconds', [0, 60]],
    ['unknownRequeryDelaysSeconds', [60, 300, 900, 1800]],
    ['agentCommissionRate', '0.1234567'],
  ])('refuses an unsafe %s: %j', async (key, value) => {
    settings.set(key, value, 'admin');
    await expect(payments.getPaymentSettings()).rejects.toThrow(
      `Invalid ${key}`,
    );
  });
});
