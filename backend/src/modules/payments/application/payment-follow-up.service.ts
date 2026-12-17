import { EntityManager } from 'typeorm';
import { PaymentStatus } from '../domain/payment-status';
import { PaymentRepository } from '../infrastructure/payment.repository';
import { callBiller } from './call-biller';
import {
  BillerCallback,
  BillerInteractionPort,
  BillerPort,
  SettingsPort,
} from './payment-ports';
import { PaymentFailure, PaymentService } from './payment.service';

// Finds out what happened to payments that have no final result yet.
export class PaymentFollowUpService {
  constructor(
    private readonly manager: EntityManager,
    private readonly payments: PaymentService,
    private readonly biller: BillerPort,
    private readonly interactions: BillerInteractionPort,
    private readonly settings: SettingsPort,
  ) {}

  // The row lock makes simultaneous callbacks wait for each other, so only the
  // first one finds the payment without a result.
  handleCallback(callback: BillerCallback): Promise<void> {
    return this.manager.transaction(async (manager) => {
      const payments = new PaymentRepository(manager);
      const match = await payments.findByReference(callback.paymentReference);
      const payment =
        match?.billerId === callback.billerId
          ? await payments.findByIdForUpdate(match.id)
          : null;
      if (!payment) {
        await this.interactions.addCallback(manager, callback, {
          paymentId: null,
          isDuplicate: false,
          correlationError: 'No such payment for this biller',
        });
        return;
      }

      const { status } = payment.lifecycle;
      const { response } = callback;
      let isDuplicate = false;
      let correlationError: string | null = null;
      if (
        response.outcome === 'CONFIRMED' &&
        response.billerReference &&
        payment.billerReference &&
        response.billerReference !== payment.billerReference
      ) {
        correlationError = 'Different biller reference';
      } else if (
        status === PaymentStatus.SentToBiller ||
        status === PaymentStatus.Unknown
      ) {
        await this.payments.applyTo(manager, payment, response);
      } else if (
        status ===
        (response.outcome === 'CONFIRMED'
          ? PaymentStatus.Completed
          : PaymentStatus.Refunded)
      ) {
        isDuplicate = true;
      } else {
        correlationError = `Unexpected for a payment in ${status}`;
      }
      await this.interactions.addCallback(manager, callback, {
        paymentId: payment.id,
        isDuplicate,
        correlationError,
      });
    });
  }

  // Sends at most one query per payment, when its next one is due. After the
  // last one the payment stays Unknown and waits for reconciliation.
  // shortcut: checks all Unknown payments one at a time; query in parallel and
  // skip finished ones if there are ever many.
  async queryUnknownPayments(now: Date): Promise<PaymentFailure[]> {
    const unknown = await new PaymentRepository(this.manager).findUnknown();
    const failures: PaymentFailure[] = [];
    for (const { id } of unknown) {
      try {
        await this.queryIfDue(id, now);
      } catch (error) {
        failures.push({ paymentId: id, error });
      }
    }
    return failures;
  }

  private async queryIfDue(paymentId: string, now: Date): Promise<void> {
    const { statusQueryMinutes, billerTimeoutSeconds } =
      await this.settings.getPaymentSettings(this.manager);

    // The query is saved before it is sent, so two jobs cannot send the same
    // one. If a crash follows, that query counts as unanswered.
    const query = await this.manager.transaction(async (manager) => {
      const payment = await new PaymentRepository(manager).findByIdForUpdate(
        paymentId,
      );
      if (payment?.lifecycle.status !== PaymentStatus.Unknown) {
        return null;
      }
      const retryNo =
        (await this.interactions.countStatusQueries(manager, paymentId)) + 1;
      const minutes = statusQueryMinutes[retryNo - 1];
      if (
        minutes === undefined ||
        payment.unknownAt!.getTime() + minutes * 60_000 > now.getTime()
      ) {
        return null;
      }
      await this.interactions.addStatusQuery(manager, payment, retryNo);
      return { payment, retryNo };
    });
    if (!query) {
      return;
    }

    const response = await callBiller(
      () => this.biller.queryPayment(query.payment),
      billerTimeoutSeconds,
    );
    await this.manager.transaction(async (manager) => {
      const payment = await new PaymentRepository(manager).findByIdForUpdate(
        paymentId,
      );
      await this.payments.applyTo(manager, payment!, response);
      await this.interactions.saveStatusAnswer(
        manager,
        paymentId,
        query.retryNo,
        response,
      );
    });
  }
}
