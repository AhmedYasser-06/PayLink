import { Decimal } from 'decimal.js';
import { ValueTransformer } from 'typeorm';
import { MONEY, RATE } from './numeric-column';

const money = MONEY.transformer as ValueTransformer;
const rate = RATE.transformer as ValueTransformer;

describe('numeric columns', () => {
  it.each(['0.01', '352.50', '8.03', '10000.00', '99999999999999999.99'])(
    'sends and reads %s exactly',
    (value) => {
      const sent = money.to(new Decimal(value));
      expect(typeof sent).toBe('string');
      expect(money.from(sent)).toEqual(new Decimal(value));
    },
  );

  it('keeps six decimals in a rate, without money rounding', () => {
    expect(rate.to(new Decimal('0.015'))).toBe('0.015');
    expect(rate.to(new Decimal('0.333333'))).toBe('0.333333');
    expect(rate.to(new Decimal('0.0000001').times(10))).toBe('0.000001');
  });

  it.each(['1.005', 'NaN', 'Infinity'])('refuses money of %s', (value) => {
    expect(() => money.to(new Decimal(value))).toThrow('does not fit');
  });

  it('refuses a rate with seven decimals', () => {
    expect(() => rate.to(new Decimal('0.1234567'))).toThrow('does not fit');
  });

  it('passes null through', () => {
    expect(money.to(null)).toBeNull();
    expect(money.from(null)).toBeNull();
  });
});
