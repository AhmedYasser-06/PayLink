import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  HttpCode,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { PaymentFollowUpService } from '../../payments/application/payment-follow-up.service';
import { isValidSecret, parseTopUpNetCallback } from './topupnet-callback';

@Controller('callbacks')
export class TopUpNetCallbackController {
  constructor(private readonly followUp: PaymentFollowUpService) {}

  @Post('topupnet')
  @HttpCode(200)
  @ApiOperation({ summary: 'Final result of a TopUpNet top-up' })
  async receive(
    @Headers('x-callback-secret') secret: string | undefined,
    @Body() body: unknown,
  ): Promise<void> {
    if (!isValidSecret(secret, process.env.TOPUPNET_CALLBACK_SECRET)) {
      throw new UnauthorizedException();
    }
    const callback = parseTopUpNetCallback(body);
    if (!callback) {
      throw new BadRequestException('Not a final TopUpNet result');
    }
    await this.followUp.handleCallback(callback);
  }
}
