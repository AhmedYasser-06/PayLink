import { Decimal } from 'decimal.js';
import { compare, LocalPayment } from './compare';

const payment = (status: string, inPeriod = true): LocalPayment => ({
  id: 'p1',
  reference: 'PL-1',
  status,
  amount: new Decimal('350'),
  inPeriod,
});
const entry = (amount = '350.00') => ({
  paymentReference: 'PL-1',
  billerReference: 'E1',
  amount: new Decimal(amount),
});

describe('reconciliation comparison', () => {
  it('finds no difference for a matching completed payment', () => {
    expect(compare([payment('Completed')], [entry()])).toEqual([]);
  });

  // Hard case 7.
  it('flags a payment that PayLink has as Failed, without changing it', () => {
    const [difference] = compare([payment('Refunded')], [entry()]);
    expect(difference).toMatchObject({ paymentId: 'p1', resolution: null });
  });

  it('settles Unknown payments from the file', () => {
    expect(compare([payment('Unknown')], [entry()])[0].resolution).toBe('CONFIRMED');
    expect(compare([payment('Unknown')], [])[0].resolution).toBe('REFUSED');
    expect(compare([payment('Unknown', false)], [])).toEqual([]);
  });

  it('never resolves a payment whose amount differs', () => {
    expect(compare([payment('Unknown')], [entry('35.00')])).toEqual([
      expect.objectContaining({ description: 'Amounts differ', resolution: null }),
    ]);
  });

  it('flags unknown references, duplicates and missing payments', () => {
    expect(compare([], [entry()])).toHaveLength(1);
    expect(compare([payment('Completed')], [entry(), entry()])).toHaveLength(1);
    expect(compare([payment('Completed')], [])).toHaveLength(1);
  });
});
