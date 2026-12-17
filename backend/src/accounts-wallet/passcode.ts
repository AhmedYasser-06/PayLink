import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify<string, Buffer, number, Buffer>(scrypt);
const KEY_LENGTH = 32;

// The limit stops very long input from wasting CPU time.
export function isValidPasscode(passcode: unknown): passcode is string {
  return (
    typeof passcode === 'string' &&
    passcode.trim().length >= 8 &&
    passcode.length <= 128
  );
}

export async function hashPasscode(passcode: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(passcode, salt, KEY_LENGTH);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}

export async function matchesPasscode(
  passcode: string,
  hash: string,
): Promise<boolean> {
  const [salt, key] = hash.split(':').map((part) => Buffer.from(part, 'hex'));
  return timingSafeEqual(await derive(passcode, salt, KEY_LENGTH), key);
}
