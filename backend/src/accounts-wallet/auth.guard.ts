import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AccountRole } from './accounts-wallet.types';
import { AccountsService } from './accounts.service';

const ROLES = 'roles';

// Without it, every logged-in account is allowed.
export const Roles = (...roles: AccountRole[]) => SetMetadata(ROLES, roles);

export interface AuthenticatedRequest {
  headers: { authorization?: string };
  account: { id: string; role: AccountRole };
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly accounts: AccountsService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = /^Bearer (\S+)$/i.exec(
      request.headers.authorization ?? '',
    )?.[1];
    if (!token) {
      throw new UnauthorizedException('Log in first');
    }
    request.account = await this.accounts.authenticate(token);

    const roles = this.reflector.getAllAndOverride<AccountRole[] | undefined>(
      ROLES,
      [context.getHandler(), context.getClass()],
    );
    if (roles && !roles.includes(request.account.role)) {
      throw new ForbiddenException('Not allowed for this account');
    }
    return true;
  }
}
