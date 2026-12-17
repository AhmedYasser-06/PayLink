import { Injectable } from '@nestjs/common';

export interface AuditRecord {
  id: string;
  actor: string;
  action: string;
  entityType: string;
  entityId: string;
  reason: string;
  at: string;
}

// Append-only audit log (FR-25): there is deliberately no update or delete method.
@Injectable()
export class AuditService {
  private readonly records: AuditRecord[] = [];
  private seq = 1;

  record(params: Omit<AuditRecord, 'id' | 'at'>): AuditRecord {
    for (const field of ['actor', 'action', 'entityType', 'entityId', 'reason'] as const) {
      if (!params[field]?.trim()) {
        throw new Error(`Audit ${field} is required`);
      }
    }

    const record: AuditRecord = Object.freeze({
      id: `aud-${this.seq}`,
      actor: params.actor,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      reason: params.reason,
      at: new Date().toISOString(),
    });
    this.seq += 1;
    this.records.push(record);
    return record;
  }

  findByEntityId(entityId: string): AuditRecord[] {
    return this.records.filter((r) => r.entityId === entityId);
  }

  findByActor(actor: string): AuditRecord[] {
    return this.records.filter((r) => r.actor === actor);
  }

  findAll(): AuditRecord[] {
    return this.records.slice();
  }
}
