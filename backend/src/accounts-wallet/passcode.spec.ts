import { hashPasscode, isValidPasscode, matchesPasscode } from './passcode';

describe('passcode', () => {
  it('stores a different hash every time and never the passcode', async () => {
    const [a, b] = await Promise.all([
      hashPasscode('correct horse'),
      hashPasscode('correct horse'),
    ]);
    expect(a).not.toBe(b);
    expect(a).not.toContain('correct');
    expect(await matchesPasscode('correct horse', a)).toBe(true);
    expect(await matchesPasscode('Correct horse', a)).toBe(false);
  });

  it.each([undefined, '', '1234567', '        ', 'x'.repeat(129)])(
    'refuses %j',
    (passcode) => expect(isValidPasscode(passcode)).toBe(false),
  );
});
