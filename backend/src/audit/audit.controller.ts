import { Controller, Get, Query } from '@nestjs/common';
import { AuditRecord, AuditService } from './audit.service';

@Controller('audit')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  list(@Query('entityId') entityId?: string, @Query('actor') actor?: string): AuditRecord[] {
    if (entityId) {
      return this.audit.findByEntityId(entityId);
    }
    if (actor) {
      return this.audit.findByActor(actor);
    }
    return this.audit.findAll();
  }
}
