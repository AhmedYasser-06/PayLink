import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AccountsService } from '../../../accounts-wallet/accounts.service';
import { BillerAdminService } from '../application/biller-admin.service';
import { BillerAdminController } from './biller-admin.controller';

// Real HTTP requests and the real login guard; the services are fakes.
const createBiller = jest.fn().mockResolvedValue({ id: 'biller-1' });

@Module({
  controllers: [BillerAdminController],
  providers: [
    { provide: BillerAdminService, useValue: { createBiller } },
    {
      provide: AccountsService,
      useValue: {
        authenticate: async (token: string) => ({ id: token, role: token }),
      },
    },
  ],
})
class TestModule {}

describe('BillerAdminController', () => {
  it('passes the logged-in admin to the service, and refuses others', async () => {
    const app = await NestFactory.create(TestModule, { logger: false });
    await app.listen(0, '127.0.0.1');
    try {
    const url = `${await app.getUrl()}/admin/billers`;
    const post = (token: string) =>
      fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name: 'NetCo', adapterKey: 'electroco' }),
      });

    expect((await post('admin')).status).toBe(201);
    expect(createBiller).toHaveBeenCalledWith('admin', {
      name: 'NetCo',
      adapterKey: 'electroco',
    });
    expect((await post('support')).status).toBe(403);
    } finally {
      await app.close();
    }
  });
});
