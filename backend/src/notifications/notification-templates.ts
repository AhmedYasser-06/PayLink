import { DomainEvent } from '../events/domain-events';

type PaymentCompleted = Extract<DomainEvent, { type: 'payment.completed' }>;
type PaymentFailed = Extract<DomainEvent, { type: 'payment.failed' }>;

export const templates = {
  'payment.completed': (e: PaymentCompleted) =>
    `PayLink: your payment ${e.paymentId} to ${e.billerName} is complete. ` +
    `Amount ${e.amount} EGP + fee ${e.fee} EGP = ${e.total} EGP.`,
  'payment.failed': (e: PaymentFailed) =>
    `PayLink: your payment ${e.paymentId} of ${e.total} EGP to ${e.billerName} failed. ` +
    `Reason: ${e.reason}.`,
};

export type TemplateName = keyof typeof templates;
