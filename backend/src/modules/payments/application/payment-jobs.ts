import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { PaymentFollowUpService } from './payment-follow-up.service';
import { PaymentService } from './payment.service';

const INTERVAL_MS = 30_000;

// All state is in the database, so a restart loses nothing.
// Not registered in AppModule yet, like PaymentController.
@Injectable()
export class PaymentJobs
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(PaymentJobs.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly payments: PaymentService,
    private readonly followUp: PaymentFollowUpService,
  ) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.run(), INTERVAL_MS);
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  async run(): Promise<void> {
    if (this.running) {
      return;
    }
    this.running = true;
    try {
      const failures = [
        ...(await this.payments.recoverInterrupted(new Date())),
        ...(await this.followUp.queryUnknownPayments(new Date())),
      ];
      for (const { paymentId, error } of failures) {
        this.logger.error(`Payment ${paymentId}: ${String(error)}`);
      }
    } catch (error) {
      this.logger.error(`Payment job failed: ${String(error)}`);
    } finally {
      this.running = false;
    }
  }
}
