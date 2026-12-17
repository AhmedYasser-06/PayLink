import { setTimeout as sleep } from 'node:timers/promises';
import { BillerResponse } from './payment-ports';

// After a timeout or a connection error the biller may still have processed the
// payment, so both mean NO_RESPONSE and never a refusal.
export async function callBiller(
  call: () => Promise<BillerResponse>,
  timeoutSeconds: number,
): Promise<BillerResponse> {
  const noResponse: BillerResponse = { outcome: 'NO_RESPONSE' };
  try {
    return await Promise.race([
      call(),
      sleep(timeoutSeconds * 1000, noResponse, { ref: false }),
    ]);
  } catch {
    return noResponse;
  }
}
