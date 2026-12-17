import { EntityManager } from 'typeorm';
import type {
  BillerCallback,
  BillerInteractionPort,
  BillerResponse,
} from '../../payments/application/payment-ports';
import type { Payment } from '../../payments/domain/payment';

// Values for the columns outcome, biller_reference and refusal_reason.
function columns(response: BillerResponse) {
  return [
    response.outcome,
    'billerReference' in response ? response.billerReference : null,
    'reason' in response ? response.reason : null,
  ];
}

export class BillerInteractionRepository implements BillerInteractionPort {
  async countStatusQueries(
    manager: EntityManager,
    paymentId: string,
  ): Promise<number> {
    const [row] = await manager.query(
      `SELECT count(*)::int AS total FROM biller_interactions
       WHERE payment_id = $1 AND interaction_type = 'STATUS_QUERY'`,
      [paymentId],
    );
    return row.total;
  }

  async addStatusQuery(
    manager: EntityManager,
    payment: Payment,
    retryNo: number,
  ): Promise<void> {
    await manager.query(
      `INSERT INTO biller_interactions
         (biller_id, payment_id, interaction_type, outcome, payment_reference, retry_no)
       VALUES ($1, $2, 'STATUS_QUERY', 'NO_RESPONSE', $3, $4)`,
      [payment.billerId, payment.id, payment.reference, retryNo],
    );
  }

  async saveStatusAnswer(
    manager: EntityManager,
    paymentId: string,
    retryNo: number,
    response: BillerResponse,
  ): Promise<void> {
    await manager.query(
      `UPDATE biller_interactions
       SET outcome = $3, biller_reference = $4, refusal_reason = $5
       WHERE payment_id = $1 AND retry_no = $2
         AND interaction_type = 'STATUS_QUERY'`,
      [paymentId, retryNo, ...columns(response)],
    );
  }

  async addCallback(
    manager: EntityManager,
    callback: BillerCallback,
    result: {
      paymentId: string | null;
      isDuplicate: boolean;
      correlationError: string | null;
    },
  ): Promise<void> {
    await manager.query(
      `INSERT INTO biller_interactions
         (biller_id, payment_id, interaction_type, outcome, biller_reference,
          refusal_reason, payment_reference, is_duplicate, correlation_error)
       VALUES ($1, $2, 'CALLBACK', $3, $4, $5, $6, $7, $8)`,
      [
        callback.billerId,
        result.paymentId,
        ...columns(callback.response),
        callback.paymentReference,
        result.isDuplicate,
        result.correlationError,
      ],
    );
  }
}
