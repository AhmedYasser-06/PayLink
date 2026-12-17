import { InvalidPaymentTransitionError } from './invalid-payment-transition.error';
import { PaymentLifecycle } from './payment-lifecycle';
import { PaymentStatus } from './payment-status';

describe('restoring a PaymentLifecycle', () => {
  it.each(Object.values(PaymentStatus))('resumes in %s', (status) => {
    expect(new PaymentLifecycle(status).status).toBe(status);
  });

  it('applies the rules of the restored status', () => {
    const payment = new PaymentLifecycle(PaymentStatus.Unknown);

    expect(() => payment.markRefunded()).toThrow(InvalidPaymentTransitionError);
    expect(() => payment.markFundsHeld()).toThrow(
      InvalidPaymentTransitionError,
    );
    payment.complete();
    expect(payment.status).toBe(PaymentStatus.Completed);
  });
});
