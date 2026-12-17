import { parseSettlementCsv } from './settlement-csv';

const header = 'payment_reference,biller_reference,amount';

describe('settlement file', () => {
  it('reads the lines', () => {
    const [entry] = parseSettlementCsv(`${header}\r\nPL-1,,350.00\r\n`);
    expect(entry.paymentReference).toBe('PL-1');
    expect(entry.billerReference).toBeNull();
    expect(entry.amount.toFixed(2)).toBe('350.00');
  });

  it('refuses a file with a wrong header or a bad line', () => {
    expect(() => parseSettlementCsv('a,b,c')).toThrow('first line');
    expect(() => parseSettlementCsv(`${header}\nPL-1,E1,abc`)).toThrow('line 2');
  });
});
