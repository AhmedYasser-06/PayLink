import { InvalidPaymentTransitionError } from './invalid-payment-transition.error';
import { PaymentLifecycle } from './payment-lifecycle';
import { PaymentStatus } from './payment-status';

const OPERATIONS = [
  'markFundsHeld',
  'reject',
  'markSentToBiller',
  'complete',
  'fail',
  'markUnknown',
  'markRefunded',
] as const;
type Operation = (typeof OPERATIONS)[number];

// Operations that bring a new payment to each status.
const PATHS: Record<PaymentStatus, Operation[]> = {
  Initiated: [],
  FundsHeld: ['markFundsHeld'],
  Rejected: ['reject'],
  SentToBiller: ['markFundsHeld', 'markSentToBiller'],
  Completed: ['markFundsHeld', 'markSentToBiller', 'complete'],
  Failed: ['markFundsHeld', 'markSentToBiller', 'fail'],
  Unknown: ['markFundsHeld', 'markSentToBiller', 'markUnknown'],
  Refunded: ['markFundsHeld', 'markSentToBiller', 'fail', 'markRefunded'],
};

// The documented transition table (docs/architecture.md, section 5.2).
const ALLOWED: [PaymentStatus, Operation, PaymentStatus][] = [
  [PaymentStatus.Initiated, 'markFundsHeld', PaymentStatus.FundsHeld],
  [PaymentStatus.Initiated, 'reject', PaymentStatus.Rejected],
  [PaymentStatus.FundsHeld, 'markSentToBiller', PaymentStatus.SentToBiller],
  [PaymentStatus.SentToBiller, 'complete', PaymentStatus.Completed],
  [PaymentStatus.SentToBiller, 'fail', PaymentStatus.Failed],
  [PaymentStatus.SentToBiller, 'markUnknown', PaymentStatus.Unknown],
  [PaymentStatus.Unknown, 'complete', PaymentStatus.Completed],
  [PaymentStatus.Unknown, 'fail', PaymentStatus.Failed],
  [PaymentStatus.Failed, 'markRefunded', PaymentStatus.Refunded],
];

const REFUSED = Object.values(PaymentStatus).flatMap((from) =>
  OPERATIONS.filter(
    (operation) => !ALLOWED.some(([f, o]) => f === from && o === operation),
  ).map((operation): [PaymentStatus, Operation] => [from, operation]),
);

function paymentIn(status: PaymentStatus): PaymentLifecycle {
  const payment = new PaymentLifecycle();
  PATHS[status].forEach((operation) => payment[operation]());
  expect(payment.status).toBe(status);
  return payment;
}

function expectRefused(from: PaymentStatus, operation: Operation): void {
  const payment = paymentIn(from);
  expect(() => payment[operation]()).toThrow(
    new InvalidPaymentTransitionError(from, operation),
  );
  expect(payment.status).toBe(from);
}

describe('PaymentLifecycle', () => {
  it('starts in Initiated', () => {
    expect(new PaymentLifecycle().status).toBe(PaymentStatus.Initiated);
  });

  it.each(ALLOWED)('%s allows %s and becomes %s', (from, operation, to) => {
    const payment = paymentIn(from);
    payment[operation]();
    expect(payment.status).toBe(to);
  });

  it.each(REFUSED)('%s refuses %s and stays unchanged', expectRefused);

  it.each([
    PaymentStatus.Completed,
    PaymentStatus.Rejected,
    PaymentStatus.Refunded,
  ])('%s is terminal: it refuses every operation', (status) => {
    OPERATIONS.forEach((operation) => expectRefused(status, operation));
  });

  it('never refunds an Unknown payment before it has failed', () => {
    expectRefused(PaymentStatus.Unknown, 'markRefunded');

    const payment = paymentIn(PaymentStatus.Unknown);
    payment.fail();
    payment.markRefunded();
    expect(payment.status).toBe(PaymentStatus.Refunded);
  });
});
