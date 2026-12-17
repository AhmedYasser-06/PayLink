import { Decimal } from 'decimal.js';
import { EntityManager } from 'typeorm';
import type { AccountsWalletPort } from '../modules/payments/application/payment-ports';
import { Payment } from '../modules/payments/domain/payment';
import { PaymentRepository } from '../modules/payments/infrastructure/payment.repository';
import type { SettingsService } from '../settings/settings.service';
import { AccountEntity, WalletEntity } from './accounts-wallet.entities';
import {
  AccountsService,
  isCurrentlyBlocked,
  lockAccount,
  roleOf,
} from './accounts.service';
import { PaymentFraudPipeline } from './payment-checks';
import { WalletService } from './wallet.service';

// What Payment Processing uses from this module. Everything runs in the
// payment's transaction, so a rollback also undoes the wallet.
export class AccountsWalletAdapter implements AccountsWalletPort {
  private readonly fraud = new PaymentFraudPipeline();

  constructor(
    private readonly accounts: AccountsService,
    private readonly wallet: WalletService,
    private readonly settings: Pick<SettingsService, 'get'>,
  ) {}

  async getAccount(manager: EntityManager, accountId: string) {
    const account = await manager.findOneBy(AccountEntity, { id: accountId });
    if (!account) {
      return null;
    }
    const wallet = await manager.findOneBy(WalletEntity, {
      ownerAccountId: accountId,
    });
    return { role: roleOf(account), walletId: wallet?.id ?? null };
  }

  async checkPayment(
    manager: EntityManager,
    payment: Payment,
  ): Promise<string | null> {
    // The lock comes first: two payments at once must not both pass a limit.
    const account = await lockAccount(manager, payment.initiatorAccountId);
    if (!account) {
      throw new Error(`Account not found: ${payment.initiatorAccountId}`);
    }
    const now = new Date();
    const velocityWindowSeconds = this.settings.get('velocityWindowSeconds');
    const usage = await new PaymentRepository(manager).getUsage(
      account.id,
      now,
      velocityWindowSeconds,
    );
    const result = this.fraud.evaluate({
      ...usage,
      isBlocked: isCurrentlyBlocked(account, now),
      hasHigherLimit:
        account.type === 'AGENT' || account.verificationLevel === 'VERIFIED',
      billAmount: payment.amount,
      serviceFee: payment.serviceFee,
      rules: {
        dailyLimitBasic: new Decimal(this.settings.get('dailyLimitBasic')),
        dailyLimitVerified: new Decimal(
          this.settings.get('dailyLimitVerified'),
        ),
        singlePaymentMin: new Decimal(this.settings.get('singlePaymentMin')),
        singlePaymentMax: new Decimal(this.settings.get('singlePaymentMax')),
        velocityMaxPayments: this.settings.get('velocityMaxPayments'),
        velocityWindowSeconds,
      },
    });
    if (result.blockAccount) {
      await this.accounts.blockTemporarily(
        manager,
        account.id,
        new Date(
          now.getTime() + this.settings.get('velocityBlockSeconds') * 1000,
        ),
        result.reason!,
      );
    }
    return result.allowed ? null : result.reason!;
  }

  hold(manager: EntityManager, payment: Payment) {
    return this.wallet.hold(manager, payment);
  }

  capture(manager: EntityManager, payment: Payment) {
    return this.wallet.capture(manager, payment);
  }

  release(manager: EntityManager, payment: Payment) {
    return this.wallet.release(manager, payment);
  }

  creditCommission(
    manager: EntityManager,
    paymentId: string,
    agentAccountId: string,
    amount: Decimal,
  ) {
    return this.wallet.creditCommission(
      manager,
      paymentId,
      agentAccountId,
      amount,
    );
  }
}
