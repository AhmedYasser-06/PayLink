import { BadRequestException, Body, Controller, Get, Headers, Param, Put } from '@nestjs/common';
import { SettingsService } from './settings.service';

@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  getAll() {
    return this.settings.getAll();
  }

  @Put(':key')
  update(
    @Param('key') key: string,
    @Body() body: { value?: unknown } | undefined,
    @Headers('x-actor-id') actorId?: string,
  ) {
    if (body?.value === undefined) {
      throw new BadRequestException('Body must be {"value": ...}');
    }
    try {
      return { key, value: this.settings.set(key, body.value, actorId?.trim() || 'admin') };
    } catch (err) {
      throw new BadRequestException((err as Error).message);
    }
  }
}
