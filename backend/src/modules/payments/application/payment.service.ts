import { randomUUID } from 'node:crypto';
import { Decimal } from 'decimal.js';
import { EntityManager } from 'typeorm';
import { calculateServiceFee, recordEarnings } from '../../fees/application/fees';
import {
  Payment,
  PaymentRequestData,
  PaymentStatusChange,
} from '../domain/payment';
import { PaymentLifecycle } from '../domain/payment-lifecycle';
import {
  InvalidPaymentAmountError,
  PaymentNotAllowedError,
  PaymentTotalChangedError,
} from '../domain/payment-request.error';
import { PaymentStatus } from '../domain/payment-status';
import { PaymentRepository } from '../infrastructure/payment.repository';
import { callBiller } from './call-biller';
import { createPayment, findExistingPayment } from './create-payment';
import {
  AccountsWalletPort,
  AuditPort,
  BillerPort,
  BillerResponse,
  SettingsPort,
} from './payment-ports';

export interface PayBillRequest extends PaymentRequestData {
  initiatorAccountId: string;
  idempotencyKey: string;
  // The total the payer saw and accepted.
  confirmedTotal: Decimal;
}

export interface PaymentFailure {
  paymentId: string;
  error: unknown;
}

export class PaymentService {
  constructor(
    private readonly manager: EntityManager,
    private readonly wallet: AccountsWalletPort,
    private readonly biller: BillerPort,
    private readonly audit: AuditPort,
    private readonly settings: SettingsPort,
    // Tells Notifications about a completed or refunded payment, after the commit.
    private readonly onOutcome: (
      manager: EntityManager,
      payment: Payment,
    ) => Promise<void> = () => Promise.resolve(),
  ) {}

  async payBill(request: PayBillRequest): Promise<Payment> {
    const { amount } = request;
    if (!amount.isFinite() || amount.lte(0) || amount.decimalPlaces() > 2) {
      throw new InvalidPaymentAmountError();
    }
    // Before the total is calculated: a retry gets its original result even if
    // a promotion has ended since.
    const existing = await findExistingPayment(this.manager, request);
    if (existing) {
      return existing;
    }

    const { payment, created } = await this.reserve(request);
    if (!created || payment.lifecycle.status !== PaymentStatus.FundsHeld) {
      return payment;
    }
    return this.send(payment);
  }

  // For support staff (FR-20): any payment, with every change of its status.
  async findWithHistory(
    reference: string,
  ): Promise<{ payment: Payment; history: PaymentStatusChange[] } | null> {
    const payments = new PaymentRepository(this.manager);
    const payment = await payments.findByReference(reference);
    return (
      payment && {
        payment,
        history: await payments.findStatusHistory(payment.id),
      }
    );
  }

  // Only the payer and the customer the bill belongs to can see a payment.
  async getPayment(
    reference: string,
    accountId: string,
  ): Promise<Payment | null> {
    const payment = await new PaymentRepository(this.manager).findByReference(
      reference,
    );
    return payment &&
      [payment.initiatorAccountId, payment.beneficiaryAccountId].includes(
        accountId,
      )
      ? payment
      : null;
  }

  // Continues payments that a crash interrupted, and stops waiting for late
  // callbacks. A payment that may have been sent becomes Unknown and is never
  // sent twice. Returns the failures.
  async recoverInterrupted(now: Date): Promise<PaymentFailure[]> {
    const { billerTimeoutSeconds } = await this.settings.getPaymentSettings(
      this.manager,
    );
    const interrupted = await new PaymentRepository(
      this.manager,
    ).findInterrupted(
      // Twice the limit, so a call in progress is not mistaken for a crash.
      new Date(now.getTime() - 2 * billerTimeoutSeconds * 1000),
      now,
    );
    const failures: PaymentFailure[] = [];
    for (const payment of interrupted) {
      try {
        if (payment.lifecycle.status === PaymentStatus.FundsHeld) {
          await this.send(payment);
        } else {
          await this.applyBillerResponse(payment.id, {
            outcome: 'NO_RESPONSE',
          });
        }
      } catch (error) {
        failures.push({ paymentId: payment.id, error });
      }
    }
    return failures;
  }

  applyBillerResponse(
    paymentId: string,
    response: BillerResponse,
  ): Promise<Payment> {
    return this.manager.transaction(async (manager) =>
      this.applyTo(manager, await this.lock(manager, paymentId), response),
    );
  }

  // The caller must hold the lock on the payment. Safe to call again: only a
  // payment that waits for a result can change.
  async applyTo(
    manager: EntityManager,
    payment: Payment,
    response: BillerResponse,
  ): Promise<Payment> {
    const { status } = payment.lifecycle;
    if (
      status !== PaymentStatus.SentToBiller &&
      status !== PaymentStatus.Unknown
    ) {
      return payment;
    }

    switch (response.outcome) {
      case 'CONFIRMED':
        payment.billerReference ??= response.billerReference;
        await this.complete(manager, payment);
        break;
      case 'REFUSED':
        payment.failureReason = response.reason;
        await this.changeStatus(manager, payment, 'fail', response.reason);
        await this.wallet.release(manager, payment);
        await this.changeStatus(
          manager,
          payment,
          'markRefunded',
          'Held funds released',
        );
        break;
      case 'ACCEPTED':
        if (status === PaymentStatus.SentToBiller && !payment.acceptedAt) {
          payment.billerReference ??= response.billerReference;
          await this.markAccepted(manager, payment);
        }
        break;
      case 'NO_RESPONSE':
        if (
          status === PaymentStatus.SentToBiller &&
          (!payment.callbackDeadline || payment.callbackDeadline < new Date())
        ) {
          payment.unknownAt = new Date();
          await this.changeStatus(
            manager,
            payment,
            'markUnknown',
            'No answer from the biller',
          );
        }
        break;
    }
    const now = payment.lifecycle.status;
    // Unknown counts only when this call made it Unknown, so it is sent once.
    if (
      now === PaymentStatus.Completed ||
      now === PaymentStatus.Refunded ||
      (now === PaymentStatus.Unknown && status !== PaymentStatus.Unknown)
    ) {
      await this.onOutcome(manager, payment);
    }
    return payment;
  }

  // One transaction: the payment, its checks and the hold are saved together.
  private async reserve(
    request: PayBillRequest,
  ): Promise<{ payment: Payment; created: boolean }> {
    return this.manager.transaction(async (manager) => {
      const { commissionRate } =
        await this.settings.getPaymentSettings(manager);
      const walletId = await this.findPayerWallet(manager, request);
      const now = new Date();
      const { confirmedTotal, ...data } = request;
      const { fee, total } = await calculateServiceFee(manager, {
        ...request,
        at: now,
      });
      if (!total.equals(confirmedTotal)) {
        throw new PaymentTotalChangedError(total);
      }

      const result = await createPayment(manager, {
        ...data,
        id: randomUUID(),
        reference: `PL-${randomUUID()}`,
        fundingWalletId: walletId,
        serviceFee: fee,
        commissionRate,
        createdAt: now,
        lifecycle: new PaymentLifecycle(),
        billerReference: null,
        failureReason: null,
        updatedAt: now,
        sentAt: null,
        acceptedAt: null,
        callbackDeadline: null,
        unknownAt: null,
      });
      if (!result.created) {
        return result;
      }

      const { payment } = result;
      let refusal = await this.wallet.checkPayment(manager, payment);
      if (refusal === null && !(await this.wallet.hold(manager, payment))) {
        refusal = 'Insufficient funds';
      }
      if (refusal === null) {
        await this.changeStatus(manager, payment, 'markFundsHeld', 'Funds held');
      } else {
        payment.failureReason = refusal;
        await this.changeStatus(manager, payment, 'reject', refusal);
      }
      return result;
    });
  }

  private async findPayerWallet(
    manager: EntityManager,
    { initiatorAccountId, beneficiaryAccountId }: PayBillRequest,
  ): Promise<string> {
    const payer = await this.wallet.getAccount(manager, initiatorAccountId);
    const allowed =
      payer?.role === 'agent'
        ? (await this.wallet.getAccount(manager, beneficiaryAccountId))
            ?.role === 'customer'
        : payer?.role === 'customer' &&
          initiatorAccountId === beneficiaryAccountId;
    if (!allowed || !payer?.walletId) {
      throw new PaymentNotAllowedError();
    }
    return payer.walletId;
  }

  private async send(payment: Payment): Promise<Payment> {
    // Read first: with invalid settings the payment stays held and unsent.
    const { billerTimeoutSeconds } = await this.settings.getPaymentSettings(
      this.manager,
    );
    // Saved before the call, so a crash never hides a payment that was sent.
    await this.markSent(payment.id);
    const response = await callBiller(
      () => this.biller.submitPayment(payment),
      billerTimeoutSeconds,
    );
    return this.applyBillerResponse(payment.id, response);
  }

  private markSent(paymentId: string): Promise<void> {
    return this.manager.transaction(async (manager) => {
      const payment = await this.lock(manager, paymentId);
      payment.sentAt = new Date();
      await this.changeStatus(
        manager,
        payment,
        'markSentToBiller',
        'Sent to the biller',
      );
    });
  }

  private async complete(
    manager: EntityManager,
    payment: Payment,
  ): Promise<void> {
    await this.changeStatus(
      manager,
      payment,
      'complete',
      'Confirmed by the biller',
    );
    await this.wallet.capture(manager, payment);
    const payer = await this.wallet.getAccount(
      manager,
      payment.initiatorAccountId,
    );
    if (!payer) {
      throw new Error(`Account not found: ${payment.initiatorAccountId}`);
    }
    await recordEarnings(
      manager,
      {
        ...payment,
        status: payment.lifecycle.status,
        initiatorRole: payer.role,
      },
      payment.updatedAt,
      (amount) => this.audit.recordFeeIncome(manager, payment.id, amount),
      (amount) =>
        this.wallet.creditCommission(
          manager,
          payment.id,
          payment.initiatorAccountId,
          amount,
        ),
    );
  }

  private async markAccepted(
    manager: EntityManager,
    payment: Payment,
  ): Promise<void> {
    const { callbackTimeoutMinutes } =
      await this.settings.getPaymentSettings(manager);
    const now = new Date();
    payment.acceptedAt = now;
    payment.callbackDeadline = new Date(
      now.getTime() + callbackTimeoutMinutes * 60_000,
    );
    payment.updatedAt = now;
    await new PaymentRepository(manager).update(payment);
  }

  private async lock(
    manager: EntityManager,
    paymentId: string,
  ): Promise<Payment> {
    const payment = await new PaymentRepository(manager).findByIdForUpdate(
      paymentId,
    );
    if (!payment) {
      throw new Error(`Payment not found: ${paymentId}`);
    }
    return payment;
  }

  private async changeStatus(
    manager: EntityManager,
    payment: Payment,
    operation: Exclude<keyof PaymentLifecycle, 'status'>,
    reason: string,
  ): Promise<void> {
    const payments = new PaymentRepository(manager);
    const previousStatus = payment.lifecycle.status;
    payment.lifecycle[operation]();
    payment.updatedAt = new Date();
    await payments.update(payment);
    const history = await payments.findStatusHistory(payment.id);
    await payments.addStatusChange({
      paymentId: payment.id,
      transitionNo: history.length + 1,
      previousStatus,
      newStatus: payment.lifecycle.status,
      changedAt: payment.updatedAt,
      reason,
    });
  }
}
