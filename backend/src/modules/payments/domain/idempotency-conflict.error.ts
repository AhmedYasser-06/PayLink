export class IdempotencyConflictError extends Error {
  constructor(readonly idempotencyKey: string) {
    super(
      `Idempotency key ${idempotencyKey} was already used for a different payment request`,
    );
    this.name = 'IdempotencyConflictError';
  }
}
