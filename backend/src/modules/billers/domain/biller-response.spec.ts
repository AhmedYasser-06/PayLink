import {
  normalizeAquaCo,
  normalizeElectroCo,
  normalizeTopUpNet,
} from './biller-response';

const noResponse = { outcome: 'NO_RESPONSE' };

describe('biller response normalization', () => {
  it('reads an ElectroCo confirmation and refusal', () => {
    expect(normalizeElectroCo({ status: 'PAID', transactionId: 'E1' })).toEqual(
      { outcome: 'CONFIRMED', billerReference: 'E1' },
    );
    expect(
      normalizeElectroCo({ status: 'REFUSED', reason: 'Unknown meter' }),
    ).toEqual({ outcome: 'REFUSED', reason: 'Unknown meter' });
  });

  it('reads AquaCo XML result codes', () => {
    expect(
      normalizeAquaCo(
        '<Result><Code>00</Code><Receipt>A1</Receipt></Result>',
      ),
    ).toEqual({ outcome: 'CONFIRMED', billerReference: 'A1' });
    expect(normalizeAquaCo('<Result><Code>51</Code></Result>')).toEqual({
      outcome: 'REFUSED',
      reason: 'The amount is higher than the bill',
    });
  });

  it('reads TopUpNet statuses', () => {
    expect(
      normalizeTopUpNet({ status: 'accepted', requestId: 'T1' }),
    ).toEqual({ outcome: 'ACCEPTED', billerReference: 'T1' });
    expect(
      normalizeTopUpNet({ status: 'success', requestId: 'T1' }),
    ).toEqual({ outcome: 'CONFIRMED', billerReference: 'T1' });
    expect(normalizeTopUpNet({ status: 'failed' })).toEqual({
      outcome: 'REFUSED',
      reason: 'The top-up failed',
    });
  });

  // An unclear answer must never release the customer's money.
  it('never treats an unclear answer as a refusal', () => {
    for (const body of [null, 'oops', {}, { status: 'pending' }]) {
      expect(normalizeElectroCo(body)).toEqual(noResponse);
      expect(normalizeTopUpNet(body)).toEqual(noResponse);
    }
    expect(normalizeAquaCo('<html>502</html>')).toEqual(noResponse);
    expect(normalizeAquaCo('<Result><Code>99</Code></Result>')).toEqual(
      noResponse,
    );
  });
});
