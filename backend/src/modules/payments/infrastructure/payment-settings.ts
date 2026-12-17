import { Decimal } from 'decimal.js';
import type { SettingsService } from '../../../settings/settings.service';
import type { SettingsPort } from '../application/payment-ports';

// SettingsService has no value for this yet. 15 minutes is the approved rule.
const CALLBACK_TIMEOUT_MINUTES = 15;
// Longer delays overflow setTimeout, which would then fire at once.
const MAX_TIMEOUT_SECONDS = 2_147_483;

// Reads the settings on every call, so an admin change applies immediately.
// The fee values in SettingsService are not used: fees come from fee_rules.
export class PaymentSettings implements SettingsPort {
  constructor(private readonly settings: Pick<SettingsService, 'get'>) {}

  async getPaymentSettings() {
    const rate = this.settings.get('agentCommissionRate');
    // The payments table stores the rate with six decimal places.
    if (!/^(0(\.\d{1,6})?|1(\.0{1,6})?)$/.test(rate)) {
      throw new Error(`Invalid agentCommissionRate: ${rate}`);
    }

    const billerTimeoutSeconds = this.settings.get('billerTimeoutSeconds');
    if (
      !Number.isInteger(billerTimeoutSeconds) ||
      billerTimeoutSeconds < 1 ||
      billerTimeoutSeconds > MAX_TIMEOUT_SECONDS
    ) {
      throw new Error(`Invalid billerTimeoutSeconds: ${billerTimeoutSeconds}`);
    }

    const delays = this.settings.get('unknownRequeryDelaysSeconds');
    if (
      delays.length < 1 ||
      delays.length > 3 ||
      !delays.every(
        (delay, i) => Number.isInteger(delay) && delay > (delays[i - 1] ?? 0),
      )
    ) {
      throw new Error(`Invalid unknownRequeryDelaysSeconds: ${delays.join(', ')}`);
    }

    return {
      commissionRate: new Decimal(rate),
      callbackTimeoutMinutes: CALLBACK_TIMEOUT_MINUTES,
      billerTimeoutSeconds,
      statusQueryMinutes: delays.map((seconds) => seconds / 60),
    };
  }
}
