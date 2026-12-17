import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation } from '@nestjs/swagger';
import { AuthGuard } from '../../../accounts-wallet/auth.guard';
import { CatalogError, CatalogService } from '../application/catalog.service';

@Controller()
@UseGuards(AuthGuard)
@ApiBearerAuth()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('billers')
  @ApiOperation({ summary: 'List billers and the inputs each one needs' })
  list() {
    return this.catalog.list();
  }

  @Post('services/:serviceId/inquiry')
  @HttpCode(200)
  @ApiOperation({ summary: 'Bill inquiry: amount, fee and total' })
  @ApiBody({ schema: { example: { inputs: { meterNumber: '123' } } } })
  async inquire(
    @Param('serviceId', ParseUUIDPipe) serviceId: string,
    @Body() body: { inputs?: Record<string, unknown> },
  ) {
    const inputs = body?.inputs ?? {};
    if (!Object.values(inputs).every((value) => typeof value === 'string')) {
      throw new BadRequestException('inputs must contain only text values');
    }
    try {
      return await this.catalog.inquire(
        serviceId,
        inputs as Record<string, string>,
      );
    } catch (error) {
      if (error instanceof CatalogError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }
}
