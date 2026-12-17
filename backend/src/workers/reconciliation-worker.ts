import { NestFactory } from '@nestjs/core';
import { EVENT_BUS, EventBus } from '../events/domain-events';
import { EventsModule } from '../events/events.module';
import { LoggingReconciliationHandler, subscribeReconciliation } from './reconciliation-handler';

// Separate process: reacts to settlement files from the broker, off the API's request path.
async function bootstrap() {
  if (!process.env.REDIS_URL) {
    throw new Error('REDIS_URL is required for the reconciliation worker');
  }
  const app = await NestFactory.createApplicationContext(EventsModule);
  app.enableShutdownHooks();
  subscribeReconciliation(app.get<EventBus>(EVENT_BUS), new LoggingReconciliationHandler());
}
void bootstrap();
