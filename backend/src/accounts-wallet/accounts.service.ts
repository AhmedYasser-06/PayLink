import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { EntityManager, QueryFailedError } from 'typeorm';
import { AccountsAuditPort } from './accounts-audit.port';
import {
  AccountEntity,
  SessionEntity,
  WalletEntity,
} from './accounts-wallet.entities';
import type { AccountRole } from './accounts-wallet.types';
import { hashPasscode, isValidPasscode, matchesPasscode } from './passcode';

const SESSION_HOURS = 8;

export interface NewAccount {
  fullName: string;
  phoneNumber: string;
  email: string;
  passcode: string;
}

export function roleOf(account: AccountEntity): AccountRole {
  switch (account.type) {
    case 'CUSTOMER':
      return 'customer';
    case 'AGENT':
      return 'agent';
    case 'STAFF':
      return account.staffRole === 'ADMIN' ? 'admin' : 'support';
  }
}

export function isCurrentlyBlocked(account: AccountEntity, now: Date): boolean {
  return (
    account.isBlocked && (!account.blockedUntil || account.blockedUntil > now)
  );
}

export class AccountsService {
  constructor(
    private readonly manager: EntityManager,
    private readonly audit: AccountsAuditPort,
  ) {}

  // Customers and agents get a wallet; staff do not. The actor is null when a
  // customer registers and when the first admin is created.
  async create(
    role: AccountRole,
    input: NewAccount,
    actorAccountId: string | null,
  ): Promise<AccountEntity> {
    if (!isValidPasscode(input.passcode)) {
      throw new BadRequestException('passcode needs 8 to 128 characters');
    }
    const account: AccountEntity = {
      id: randomUUID(),
      type:
        role === 'customer' ? 'CUSTOMER' : role === 'agent' ? 'AGENT' : 'STAFF',
      fullName: input.fullName.trim(),
      phoneNumber: input.phoneNumber.trim(),
      email: input.email.trim().toLowerCase(),
      passcodeHash: await hashPasscode(input.passcode),
      verificationLevel: role === 'customer' ? 'BASIC' : null,
      staffRole:
        role === 'admin' ? 'ADMIN' : role === 'support' ? 'SUPPORT' : null,
      isBlocked: false,
      blockedUntil: null,
      createdAt: new Date(),
    };
    try {
      await this.manager.transaction(async (manager) => {
        await manager.insert(AccountEntity, account);
        if (account.type !== 'STAFF') {
          await manager.insert(WalletEntity, {
            id: randomUUID(),
            ownerAccountId: account.id,
            currency: 'EGP',
          });
        }
        await this.record(
          manager,
          actorAccountId,
          'account.created',
          account.id,
          `New ${role} account`,
        );
      });
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { constraint?: string }).constraint ===
          'accounts_email_key'
      ) {
        throw new ConflictException('This email is already registered');
      }
      throw error;
    }
    return account;
  }

  // Runs at every start and does nothing once an admin exists.
  async createFirstAdmin(input: NewAccount): Promise<void> {
    if (!(await this.manager.existsBy(AccountEntity, { staffRole: 'ADMIN' }))) {
      await this.create('admin', input, null);
    }
  }

  // The token is returned once; the database keeps only its hash.
  async login(
    email: string,
    passcode: string,
  ): Promise<{ token: string; expiresAt: Date }> {
    const account = await this.manager.findOneBy(AccountEntity, {
      email: email.trim().toLowerCase(),
    });
    // Also does the slow work for an unknown email, so the response time does
    // not reveal which emails exist.
    const matches = await matchesPasscode(
      passcode,
      account?.passcodeHash ?? `${'0'.repeat(32)}:${'0'.repeat(64)}`,
    );
    if (!account || !matches) {
      throw new UnauthorizedException('Invalid credentials');
    }
    if (isCurrentlyBlocked(account, new Date())) {
      throw new ForbiddenException('Account is currently blocked');
    }
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_HOURS * 3_600_000);
    await this.manager.insert(SessionEntity, {
      tokenHash: hashToken(token),
      accountId: account.id,
      expiresAt,
    });
    return { token, expiresAt };
  }

  // Reads the account on every request, so a block applies immediately.
  async authenticate(token: string): Promise<{ id: string; role: AccountRole }> {
    const session = await this.manager.findOneBy(SessionEntity, {
      tokenHash: hashToken(token),
    });
    if (!session || session.expiresAt <= new Date()) {
      throw new UnauthorizedException('Log in again');
    }
    const account = await this.manager.findOneByOrFail(AccountEntity, {
      id: session.accountId,
    });
    if (isCurrentlyBlocked(account, new Date())) {
      throw new ForbiddenException('Account is currently blocked');
    }
    return { id: account.id, role: roleOf(account) };
  }

  async requireCustomer(accountId: string): Promise<void> {
    if (
      !(await this.manager.existsBy(AccountEntity, {
        id: accountId,
        type: 'CUSTOMER',
      }))
    ) {
      throw new NotFoundException('Customer not found');
    }
  }

  verify(accountId: string, adminId: string): Promise<void> {
    return this.change(accountId, async (manager, account) => {
      if (account.type !== 'CUSTOMER') {
        throw new BadRequestException('Only customers can be verified');
      }
      if (isCurrentlyBlocked(account, new Date())) {
        throw new ConflictException('Cannot verify a blocked account');
      }
      await manager.update(AccountEntity, accountId, {
        verificationLevel: 'VERIFIED',
      });
      await this.record(
        manager,
        adminId,
        'account.verified',
        accountId,
        'Documents checked',
      );
    });
  }

  block(accountId: string, staffId: string, reason: string): Promise<void> {
    return this.change(accountId, async (manager, account) => {
      requireCustomerOrAgent(account);
      await this.saveBlock(manager, accountId, null, staffId, reason);
    });
  }

  unblock(accountId: string, staffId: string, reason: string): Promise<void> {
    return this.change(accountId, async (manager, account) => {
      requireCustomerOrAgent(account);
      if (account.blockedUntil && isCurrentlyBlocked(account, new Date())) {
        throw new ConflictException('Temporary block is still active');
      }
      await manager.update(AccountEntity, accountId, {
        isBlocked: false,
        blockedUntil: null,
      });
      await this.record(
        manager,
        staffId,
        'account.unblocked',
        accountId,
        reason,
      );
    });
  }

  // For the velocity rule. The caller must hold the lock on the account.
  blockTemporarily(
    manager: EntityManager,
    accountId: string,
    until: Date,
    reason: string,
  ): Promise<void> {
    return this.saveBlock(manager, accountId, until, null, reason);
  }

  private async saveBlock(
    manager: EntityManager,
    accountId: string,
    blockedUntil: Date | null,
    actorAccountId: string | null,
    reason: string,
  ): Promise<void> {
    await manager.update(AccountEntity, accountId, {
      isBlocked: true,
      blockedUntil,
    });
    await this.record(
      manager,
      actorAccountId,
      'account.blocked',
      accountId,
      reason,
    );
  }

  private change(
    accountId: string,
    apply: (manager: EntityManager, account: AccountEntity) => Promise<void>,
  ): Promise<void> {
    return this.manager.transaction(async (manager) => {
      const account = await lockAccount(manager, accountId);
      if (!account) {
        throw new NotFoundException('Account not found');
      }
      await apply(manager, account);
    });
  }

  private async record(
    manager: EntityManager,
    actorAccountId: string | null,
    action: string,
    targetId: string,
    reason: string,
  ): Promise<void> {
    await this.audit.record(manager, {
      actorAccountId,
      action,
      targetType: 'account',
      targetId,
      reason,
    });
  }
}

// A plain FOR UPDATE would deadlock with the foreign key locks that two new
// payments from the same account already hold.
export function lockAccount(
  manager: EntityManager,
  id: string,
): Promise<AccountEntity | null> {
  return manager.findOne(AccountEntity, {
    where: { id },
    lock: { mode: 'for_no_key_update' },
  });
}

function requireCustomerOrAgent(account: AccountEntity): void {
  if (account.type === 'STAFF') {
    throw new BadRequestException('Only customers and agents can be blocked');
  }
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
