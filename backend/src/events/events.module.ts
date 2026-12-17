import { Global, Module } from '@nestjs/common';
import { EVENT_BUS, InProcessEventBus } from './domain-events';
import { RedisEventBus } from './redis-event-bus';

@Global()
@Module({
  providers: [
    {
      provide: EVENT_BUS,
      useFactory: () =>
        process.env.REDIS_URL ? new RedisEventBus(process.env.REDIS_URL) : new InProcessEventBus(),
    },
  ],
  exports: [EVENT_BUS],
})
export class EventsModule {}
