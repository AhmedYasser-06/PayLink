import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation } from '@nestjs/swagger';
import { AuthGuard, Roles } from '../../../accounts-wallet/auth.guard';
import {
  BillerAdminError,
  BillerAdminService,
  type NewService,
} from '../application/biller-admin.service';

// FR-6: an admin adds, edits and disables billers and services.
@Controller('admin/billers')
@UseGuards(AuthGuard)
@Roles('admin')
@ApiBearerAuth()
export class BillerAdminController {
  constructor(private readonly admin: BillerAdminService) {}

  @Get()
  @ApiOperation({ summary: 'All billers and services, including disabled ones' })
  list() {
    return this.admin.listAll();
  }

  @Post()
  @ApiOperation({ summary: 'Add a biller' })
  @ApiBody({ schema: { example: { name: 'NetCo', adapterKey: 'electroco' } } })
  create(@Req() req: unknown, @Body() body: { name: string; adapterKey: string }) {
    return this.run(() => this.admin.createBiller(actorOf(req), body ?? ({} as never)));
  }

  @Patch(':billerId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Rename a biller' })
  rename(
    @Req() req: unknown,
    @Param('billerId', ParseUUIDPipe) billerId: string,
    @Body() body: { name: string },
  ) {
    return this.run(() => this.admin.renameBiller(actorOf(req), billerId, body?.name));
  }

  @Post(':billerId/disable')
  @HttpCode(204)
  @ApiOperation({ summary: 'Disable a biller: customers no longer see it' })
  disable(@Req() req: unknown, @Param('billerId', ParseUUIDPipe) billerId: string) {
    return this.run(() => this.admin.setBillerActive(actorOf(req), billerId, false));
  }

  @Post(':billerId/enable')
  @HttpCode(204)
  @ApiOperation({ summary: 'Enable a biller again' })
  enable(@Req() req: unknown, @Param('billerId', ParseUUIDPipe) billerId: string) {
    return this.run(() => this.admin.setBillerActive(actorOf(req), billerId, true));
  }

  @Post(':billerId/services')
  @ApiOperation({ summary: 'Add a service with the inputs it needs' })
  @ApiBody({
    schema: {
      example: {
        name: 'Gas bill',
        serviceType: 'INTERNET',
        minimumAmount: '5',
        maximumAmount: '10000',
        requiredFields: ['accountNumber'],
      },
    },
  })
  createService(
    @Req() req: unknown,
    @Param('billerId', ParseUUIDPipe) billerId: string,
    @Body() body: NewService,
  ) {
    return this.run(() => this.admin.createService(actorOf(req), billerId, body ?? ({} as never)));
  }

  @Patch('services/:serviceId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Edit a service' })
  updateService(
    @Req() req: unknown,
    @Param('serviceId', ParseUUIDPipe) serviceId: string,
    @Body() body: NewService,
  ) {
    return this.run(() => this.admin.updateService(actorOf(req), serviceId, body ?? ({} as never)));
  }

  @Post('services/:serviceId/disable')
  @HttpCode(204)
  @ApiOperation({ summary: 'Disable a service' })
  disableService(@Req() req: unknown, @Param('serviceId', ParseUUIDPipe) serviceId: string) {
    return this.run(() => this.admin.setServiceActive(actorOf(req), serviceId, false));
  }

  @Post('services/:serviceId/enable')
  @HttpCode(204)
  @ApiOperation({ summary: 'Enable a service again' })
  enableService(@Req() req: unknown, @Param('serviceId', ParseUUIDPipe) serviceId: string) {
    return this.run(() => this.admin.setServiceActive(actorOf(req), serviceId, true));
  }

  private async run<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      if (error instanceof BillerAdminError) {
        if (error.message.endsWith('not found')) {
          throw new NotFoundException(error.message);
        }
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }
}

// ASSUMPTION: AuthGuard puts the logged-in account on request.user.
// Change only this function if Person 1's guard stores it differently.
function actorOf(req: unknown): string {
  const user = (req as { user?: { accountId?: string; id?: string } }).user;
  const id = user?.accountId ?? user?.id;
  if (!id) {
    throw new BadRequestException('No logged-in account on the request');
  }
  return id;
}
