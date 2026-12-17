import {
  isValidSecret,
  parseTopUpNetCallback,
  TOPUPNET_BILLER_ID,
} from './topupnet-callback';

describe('TopUpNet callback', () => {
  it('parses a final result', () => {
    expect(
      parseTopUpNetCallback({
        reference: 'PL-1',
        requestId: 'T1',
        status: 'success',
      }),
    ).toEqual({
      billerId: TOPUPNET_BILLER_ID,
      paymentReference: 'PL-1',
      response: { outcome: 'CONFIRMED', billerReference: 'T1' },
    });
  });

  it('ignores a body with no reference or no final result', () => {
    expect(parseTopUpNetCallback(null)).toBeNull();
    expect(parseTopUpNetCallback({ status: 'success' })).toBeNull();
    expect(
      parseTopUpNetCallback({ reference: 'PL-1', status: 'pending' }),
    ).toBeNull();
  });

  it('checks the shared secret', () => {
    expect(isValidSecret('abc', 'abc')).toBe(true);
    expect(isValidSecret('abd', 'abc')).toBe(false);
    expect(isValidSecret(undefined, 'abc')).toBe(false);
    expect(isValidSecret('abc', undefined)).toBe(false);
  });
});
