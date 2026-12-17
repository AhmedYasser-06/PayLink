import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation } from '@nestjs/swagger';
import { Decimal } from 'decimal.js';
import { AccountEntity } from './accounts-wallet.entities';
import { AccountsService, NewAccount, roleOf } from './accounts.service';
import { AuthGuard, Roles } from './auth.guard';
import type { AuthenticatedRequest } from './auth.guard';
import { WalletService } from './wallet.service';

const TEXT = /\S/;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}$/;
const PHONE = /^\+?\d{8,15}$/;
// Fits NUMERIC(19,2).
const MONEY = /^\d{1,17}(\.\d{1,2})?$/;

const body = (...required: string[]) =>
  ApiBody({
    schema: {
      type: 'object',
      required,
      properties: Object.fromEntries(
        required.map((name) => [name, { type: 'string' }]),
      ),
    },
  });

@Controller()
export class AccountsController {
  constructor(
    private readonly accounts: AccountsService,
    private readonly wallet: WalletService,
  ) {}

  @Post('accounts')
  @ApiOperation({ summary: 'Register as a customer' })
  @body('fullName', 'phoneNumber', 'email', 'passcode')
  async register(@Body() input: unknown) {
    return toResponse(
      await this.accounts.create('customer', newAccount(input), null),
    );
  }

  @Post('accounts/login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Log in and receive a token for 8 hours' })
  @body('email', 'passcode')
  login(@Body() input: unknown) {
    return this.accounts.login(
      text(input, 'email', TEXT),
      text(input, 'passcode', TEXT),
    );
  }

  @Post('accounts/managed')
  @UseGuards(AuthGuard)
  @Roles('admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create an agent or support account (admin)' })
  @body('role', 'fullName', 'phoneNumber', 'email', 'passcode')
  async createManaged(
    @Req() request: AuthenticatedRequest,
    @Body() input: unknown,
  ) {
    const role = text(input, 'role', /^(agent|support)$/);
    return toResponse(
      await this.accounts.create(
        role as 'agent' | 'support',
        newAccount(input),
        request.account.id,
      ),
    );
  }

  @Post('accounts/:id/verify')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  @Roles('admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Upgrade a customer to verified (admin)' })
  verify(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.accounts.verify(id, request.account.id);
  }

  @Post('accounts/:id/block')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  @Roles('support', 'admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Block a customer or agent (support, admin)' })
  @body('reason')
  block(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    return this.accounts.block(
      id,
      request.account.id,
      text(input, 'reason', TEXT),
    );
  }

  @Post('accounts/:id/unblock')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  @Roles('support', 'admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Unblock a customer or agent (support, admin)' })
  @body('reason')
  unblock(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    return this.accounts.unblock(
      id,
      request.account.id,
      text(input, 'reason', TEXT),
    );
  }

  @Get('wallet')
  @UseGuards(AuthGuard)
  @Roles('customer', 'agent')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Own balance and latest transactions' })
  async getWallet(@Req() request: AuthenticatedRequest) {
    const { available, held, entries } = await this.wallet.getWallet(
      request.account.id,
    );
    return {
      currency: 'EGP',
      available: available.toFixed(2),
      held: held.toFixed(2),
      transactions: entries.map((entry) => ({
        id: entry.id,
        type: entry.type,
        availableChange: entry.availableDelta.toFixed(2),
        heldChange: entry.heldDelta.toFixed(2),
        reason: entry.reason,
        createdAt: entry.createdAt,
      })),
    };
  }

  @Post('wallet/top-ups')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  @Roles('customer', 'agent')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Top up the own wallet with a simulated card' })
  @body('amount', 'cardLast4')
  topUpByCard(@Req() request: AuthenticatedRequest, @Body() input: unknown) {
    const last4 = text(input, 'cardLast4', /^\d{4}$/);
    return this.wallet.topUp(
      request.account.id,
      money(input),
      null,
      `Simulated card ending in ${last4}`,
    );
  }

  @Post('accounts/:id/top-ups')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  @Roles('agent')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Top up the wallet of a customer with cash (agent)' })
  @body('amount')
  async topUpByCash(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: unknown,
  ) {
    await this.accounts.requireCustomer(id);
    await this.wallet.topUp(
      id,
      money(input),
      request.account.id,
      'Cash paid to an agent',
    );
  }
}

function text(input: unknown, name: string, pattern: RegExp): string {
  const value = (input as Record<string, unknown> | undefined | null)?.[name];
  if (typeof value !== 'string' || value.length > 500 || !pattern.test(value)) {
    throw new BadRequestException(`${name} is missing or invalid`);
  }
  return value;
}

function money(input: unknown): Decimal {
  const amount = new Decimal(text(input, 'amount', MONEY));
  if (amount.isZero()) {
    throw new BadRequestException('amount must be above zero');
  }
  return amount;
}

function newAccount(input: unknown): NewAccount {
  return {
    fullName: text(input, 'fullName', TEXT),
    phoneNumber: text(input, 'phoneNumber', PHONE),
    email: text(input, 'email', EMAIL),
    passcode: text(input, 'passcode', TEXT),
  };
}

function toResponse(account: AccountEntity) {
  return {
    id: account.id,
    role: roleOf(account),
    fullName: account.fullName,
    email: account.email,
    verificationLevel: account.verificationLevel?.toLowerCase() ?? null,
  };
}
