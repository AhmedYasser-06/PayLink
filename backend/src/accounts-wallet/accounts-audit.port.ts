import { EntityManager } from 'typeorm';

export const ACCOUNTS_AUDIT = Symbol('AccountsAuditPort');

// The audit log, which Person 4 owns.
export interface AccountsAuditPort {
  // Saves the record in the given transaction and returns its UUID.
  record(
    manager: EntityManager,
    record: {
      // Null when the system acts on its own.
      actorAccountId: string | null;
      action: string;
      targetType: 'account' | 'wallet';
      targetId: string;
      reason: string;
    },
  ): Promise<string>;
}
