import { Logger } from '@nestjs/common';

export type ChannelName = 'sms' | 'email' | 'push';

export interface NotificationChannel {
  send(recipientId: string, body: string): Promise<void>;
}

export type NotificationChannels = Record<ChannelName, NotificationChannel>;

// Simulated providers: they only log. A real provider replaces one class without touching the service.
class LoggingSender implements NotificationChannel {
  private readonly logger: Logger;

  constructor(name: string) {
    this.logger = new Logger(name);
  }

  send(recipientId: string, body: string): Promise<void> {
    this.logger.log(`to ${recipientId}: ${body}`);
    return Promise.resolve();
  }
}

export class SmsSender extends LoggingSender {
  constructor() {
    super('SmsSender');
  }
}

export class EmailSender extends LoggingSender {
  constructor() {
    super('EmailSender');
  }
}

export class PushSender extends LoggingSender {
  constructor() {
    super('PushSender');
  }
}
