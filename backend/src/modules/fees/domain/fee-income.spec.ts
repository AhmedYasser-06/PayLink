import { Decimal } from 'decimal.js';
import type { AccountRole } from '../../../accounts-wallet/accounts-wallet.types';
import { PaymentStatus } from '../../payments/domain/payment-status';
import { calculateFeeIncome } from './fee-income';

function income(
  status: PaymentStatus,
  initiatorRole: AccountRole,
  serviceFee: string,
) {
  return calculateFeeIncome({
    status,
    initiatorRole,
    serviceFee: new Decimal(serviceFee),
    commissionRate: new Decimal('0.40'),
  });
}

describe('calculateFeeIncome', () => {
  it.each<[AccountRole, string, string, string]>([
    ['customer', '2.50', '2.50', '2.50'],
    ['agent', '2.50', '2.50', '1.50'],
    ['agent', '0', '0', '0'],
  ])('%s payment, fee %s: gross %s, net %s', (role, fee, gross, net) => {
    expect(income(PaymentStatus.Completed, role, fee)).toEqual({
      gross: new Decimal(gross),
      net: new Decimal(net),
    });
  });

  it.each(
    Object.values(PaymentStatus).filter((s) => s !== PaymentStatus.Completed),
  )('earns nothing while the payment is %s', (status) => {
    expect(income(status, 'agent', '2.50')).toBeNull();
  });
});
