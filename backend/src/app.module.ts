import { Module } from '@nestjs/common';
import { AuditModule } from './audit/audit.module';
import { HealthController } from './health.controller';
import { SettingsModule } from './settings/settings.module';

@Module({
  imports: [AuditModule, SettingsModule],
  controllers: [HealthController],
})
export class AppModule {}
