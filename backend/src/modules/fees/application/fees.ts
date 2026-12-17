import { Decimal } from 'decimal.js';
import { EntityManager } from 'typeorm';
import {
  calculateCommission,
  CommissionablePayment,
  shouldRecordCommission,
} from '../domain/commission';
import { calculateFeeIncome } from '../domain/fee-income';
import { calculateEffectiveFee } from '../domain/promotion';
import { FeeRepository } from '../infrastructure/fee.repository';

export class FeeRuleNotFoundError extends Error {
  constructor(serviceId: string) {
    super(`No fee rule for service ${serviceId}`);
    this.name = 'FeeRuleNotFoundError';
  }
}

export async function calculateServiceFee(
  manager: EntityManager,
  payment: { serviceId: string; billerId: string; amount: Decimal; at: Date },
): Promise<{ fee: Decimal; total: Decimal }> {
  const fees = new FeeRepository(manager);
  const rule = await fees.findRule(payment.serviceId);
  if (!rule) {
    throw new FeeRuleNotFoundError(payment.serviceId);
  }
  const promotions = await fees.findPromotions(payment.billerId);
  return calculateEffectiveFee(rule, promotions, payment);
}

// Records fee income, and the commission when an agent started the payment.
export async function recordEarnings(
  manager: EntityManager,
  payment: CommissionablePayment & { id: string; initiatorAccountId: string },
  at: Date,
  recordAudit: (amount: Decimal) => Promise<string>,
  creditCommission: (amount: Decimal) => Promise<string>,
): Promise<void> {
  const income = calculateFeeIncome(payment);
  if (!income) {
    return;
  }
  const fees = new FeeRepository(manager);
  await fees.addFeeIncome({
    paymentId: payment.id,
    auditId: await recordAudit(income.gross),
    amount: income.gross,
    recordedAt: at,
  });

  const commission = calculateCommission(payment);
  if (shouldRecordCommission(commission)) {
    await fees.addCommission({
      paymentId: payment.id,
      agentAccountId: payment.initiatorAccountId,
      ledgerEntryId: await creditCommission(commission),
      rate: payment.commissionRate,
      amount: commission,
      creditedAt: at,
    });
  }
}
