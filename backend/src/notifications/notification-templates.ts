import { DomainEvent } from '../events/domain-events';

type PaymentCompleted = Extract<DomainEvent, { type: 'payment.completed' }>;
type PaymentFailed = Extract<DomainEvent, { type: 'payment.failed' }>;
type PaymentProcessing = Extract<DomainEvent, { type: 'payment.processing' }>;

export const templates = {
  'payment.completed': (e: PaymentCompleted) =>
    `PayLink: your payment ${e.paymentId} to ${e.billerName} is complete. ` +
    `Amount ${e.amount} EGP + fee ${e.fee} EGP = ${e.total} EGP.`,
  'payment.failed': (e: PaymentFailed) =>
    `PayLink: your payment ${e.paymentId} of ${e.total} EGP to ${e.billerName} failed. ` +
    `Reason: ${e.reason}.`,
  // Hard case 2: the biller did not answer, so the money stays held.
  'payment.processing': (e: PaymentProcessing) =>
    `PayLink: your payment ${e.paymentId} of ${e.total} EGP to ${e.billerName} is still being processed. ` +
    'The amount stays reserved until the biller confirms.',
};

export type TemplateName = keyof typeof templates;
