import { randomUUID } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';
import { Decimal } from 'decimal.js';
import { EntityManager } from 'typeorm';
import { AccountsAuditPort } from './accounts-audit.port';
import {
  FundHoldEntity,
  LedgerEntryEntity,
  TopUpEntity,
  WalletEntity,
} from './accounts-wallet.entities';

export interface HeldPayment {
  id: string;
  reference: string;
  initiatorAccountId: string;
  fundingWalletId: string;
  amount: Decimal;
  serviceFee: Decimal;
}

// Every change writes a ledger entry and its audit record in one transaction.
// Balances are always the sum of the ledger.
export class WalletService {
  constructor(
    private readonly manager: EntityManager,
    private readonly audit: AccountsAuditPort,
  ) {}

  async getWallet(accountId: string): Promise<{
    available: Decimal;
    held: Decimal;
    entries: LedgerEntryEntity[];
  }> {
    const wallet = await this.walletOf(this.manager, accountId);
    return {
      ...(await this.balance(this.manager, wallet.id)),
      // shortcut: newest 100 entries only, add paging when customers need more.
      entries: await this.manager.find(LedgerEntryEntity, {
        where: { walletId: wallet.id },
        order: { createdAt: 'DESC' },
        take: 100,
      }),
    };
  }

  // With a cash agent it is an agent top-up, otherwise a simulated card.
  topUp(
    accountId: string,
    amount: Decimal,
    cashAgentId: string | null,
    reason: string,
  ): Promise<void> {
    return this.manager.transaction(async (manager) => {
      const wallet = await this.walletOf(manager, accountId);
      const topUp: TopUpEntity = {
        id: randomUUID(),
        walletId: wallet.id,
        cashAgentId,
        amount,
        method: cashAgentId ? 'AGENT_CASH' : 'SIMULATED_CARD',
        createdAt: new Date(),
      };
      await manager.insert(TopUpEntity, topUp);
      await this.addEntry(manager, cashAgentId ?? accountId, {
        walletId: wallet.id,
        topUpId: topUp.id,
        type: 'TOP_UP',
        availableDelta: amount,
        heldDelta: new Decimal(0),
        reason,
      });
    });
  }

  // Returns false when the balance is too low.
  async hold(manager: EntityManager, payment: HeldPayment): Promise<boolean> {
    const total = payment.amount.plus(payment.serviceFee);
    // Read the balance only after the lock, so two payments cannot both see
    // the same money.
    await manager.findOneOrFail(WalletEntity, {
      where: { id: payment.fundingWalletId },
      lock: { mode: 'for_no_key_update' },
    });
    const { available } = await this.balance(manager, payment.fundingWalletId);
    if (available.lt(total)) {
      return false;
    }
    const hold: FundHoldEntity = {
      id: randomUUID(),
      paymentId: payment.id,
      walletId: payment.fundingWalletId,
      amount: total,
      status: 'ACTIVE',
      createdAt: new Date(),
      resolvedAt: null,
    };
    await manager.insert(FundHoldEntity, hold);
    await this.addEntry(manager, payment.initiatorAccountId, {
      walletId: hold.walletId,
      paymentId: payment.id,
      holdId: hold.id,
      type: 'HOLD',
      availableDelta: total.negated(),
      heldDelta: total,
      reason: `Held for payment ${payment.reference}`,
    });
    return true;
  }

  capture(manager: EntityManager, payment: HeldPayment): Promise<void> {
    return this.resolve(manager, payment, 'CAPTURED');
  }

  release(manager: EntityManager, payment: HeldPayment): Promise<void> {
    return this.resolve(manager, payment, 'RELEASED');
  }

  async creditCommission(
    manager: EntityManager,
    paymentId: string,
    agentAccountId: string,
    amount: Decimal,
  ): Promise<string> {
    const wallet = await this.walletOf(manager, agentAccountId);
    return this.addEntry(manager, null, {
      walletId: wallet.id,
      paymentId,
      type: 'COMMISSION',
      availableDelta: amount,
      heldDelta: new Decimal(0),
      reason: 'Agent commission',
    });
  }

  private async resolve(
    manager: EntityManager,
    payment: HeldPayment,
    status: 'CAPTURED' | 'RELEASED',
  ): Promise<void> {
    const hold = await manager.findOne(FundHoldEntity, {
      where: { paymentId: payment.id, status: 'ACTIVE' },
      lock: { mode: 'pessimistic_write' },
    });
    if (!hold) {
      throw new Error(`No active hold for payment ${payment.id}`);
    }
    await manager.update(FundHoldEntity, hold.id, {
      status,
      resolvedAt: new Date(),
    });
    const captured = status === 'CAPTURED';
    await this.addEntry(manager, null, {
      walletId: hold.walletId,
      paymentId: payment.id,
      holdId: hold.id,
      type: captured ? 'CAPTURE' : 'RELEASE',
      availableDelta: captured ? new Decimal(0) : hold.amount,
      heldDelta: hold.amount.negated(),
      reason: `${captured ? 'Paid' : 'Returned'}: payment ${payment.reference}`,
    });
  }

  private async addEntry(
    manager: EntityManager,
    actorAccountId: string | null,
    entry: Pick<
      LedgerEntryEntity,
      'walletId' | 'type' | 'availableDelta' | 'heldDelta' | 'reason'
    > &
      Partial<LedgerEntryEntity>,
  ): Promise<string> {
    const id = randomUUID();
    const auditId = await this.audit.record(manager, {
      actorAccountId,
      action: `ledger.${entry.type}`,
      targetType: 'wallet',
      targetId: entry.walletId,
      reason: entry.reason,
    });
    await manager.insert(LedgerEntryEntity, {
      ...entry,
      id,
      auditId,
      createdAt: new Date(),
    });
    return id;
  }

  private async walletOf(
    manager: EntityManager,
    accountId: string,
  ): Promise<WalletEntity> {
    const wallet = await manager.findOneBy(WalletEntity, {
      ownerAccountId: accountId,
    });
    if (!wallet) {
      throw new NotFoundException('This account has no wallet');
    }
    return wallet;
  }

  private async balance(
    manager: EntityManager,
    walletId: string,
  ): Promise<{ available: Decimal; held: Decimal }> {
    const [row] = await manager.query<{ available: string; held: string }[]>(
      `SELECT coalesce(sum(available_delta), 0) AS available,
              coalesce(sum(held_delta), 0) AS held
       FROM ledger_entries WHERE wallet_id = $1`,
      [walletId],
    );
    return {
      available: new Decimal(row.available),
      held: new Decimal(row.held),
    };
  }
}
