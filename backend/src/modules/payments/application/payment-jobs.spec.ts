import { Logger } from '@nestjs/common';
import { PaymentFollowUpService } from './payment-follow-up.service';
import { PaymentJobs } from './payment-jobs';
import { PaymentService } from './payment.service';

describe('PaymentJobs', () => {
  it('runs every 30 seconds, never twice at once, and continues after errors', async () => {
    jest.useFakeTimers();
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    let fail!: (error: Error) => void;
    const recoverInterrupted = jest
      .fn()
      .mockReturnValueOnce(new Promise((_, reject) => (fail = reject)))
      .mockResolvedValue([]);
    const queryUnknownPayments = jest.fn().mockResolvedValue([]);
    const jobs = new PaymentJobs(
      { recoverInterrupted } as unknown as PaymentService,
      { queryUnknownPayments } as unknown as PaymentFollowUpService,
    );

    jobs.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(60_000);
    expect(recoverInterrupted).toHaveBeenCalledTimes(1);

    fail(new Error('Database is down'));
    await jest.advanceTimersByTimeAsync(30_000);
    expect(recoverInterrupted).toHaveBeenCalledTimes(2);
    expect(queryUnknownPayments).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledTimes(1);

    jobs.onApplicationShutdown();
    await jest.advanceTimersByTimeAsync(60_000);
    expect(recoverInterrupted).toHaveBeenCalledTimes(2);
    jest.useRealTimers();
    log.mockRestore();
  });
});
