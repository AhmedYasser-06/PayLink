import { EntityManager } from 'typeorm';
import { BillerAdminError, BillerAdminService } from './biller-admin.service';

function setup(results: unknown[][] = []) {
  const query = jest.fn();
  for (const rows of results) query.mockResolvedValueOnce(rows);
  query.mockResolvedValue([]);
  const manager = {
    query,
    transaction: (run: (tx: unknown) => unknown) => run(manager),
  } as unknown as EntityManager;
  const audit = jest.fn().mockResolvedValue(undefined);
  const service = new BillerAdminService(
    manager,
    (key) => key === 'electroco',
    audit,
  );
  return { service, query, audit };
}

const gas = {
  name: ' Gas bill ',
  serviceType: 'WATER',
  minimumAmount: '5',
  maximumAmount: '10000',
  requiredFields: ['accountNumber'],
};

describe('BillerAdminService', () => {
  it('adds a biller and audits who did it', async () => {
    const { service, audit } = setup([[{ billerId: 'b1' }]]);

    await expect(
      service.createBiller('admin-1', { name: ' NetCo ', adapterKey: 'electroco' }),
    ).resolves.toEqual({ billerId: 'b1' });

    expect(audit).toHaveBeenCalledWith(expect.anything(), {
      actorId: 'admin-1',
      action: 'BILLER_CREATED',
      targetId: 'b1',
      details: { name: 'NetCo', adapterKey: 'electroco' },
    });
  });

  it('refuses a biller with no adapter in the code', async () => {
    const { service, query } = setup();

    await expect(
      service.createBiller('a', { name: 'X', adapterKey: 'nope' }),
    ).rejects.toThrow('No adapter exists');
    expect(query).not.toHaveBeenCalled();
  });

  it('says so when the adapter key is already used', async () => {
    const { service, query } = setup();
    query.mockReset();
    query.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: '23505' }));

    await expect(
      service.createBiller('a', { name: 'X', adapterKey: 'electroco' }),
    ).rejects.toThrow('already exists');
  });

  it('disables a biller instead of deleting it', async () => {
    const { service, query, audit } = setup([[{ biller_id: 'b1' }]]);

    await service.setBillerActive('admin-1', 'b1', false);

    expect(query.mock.calls[0][0]).toContain('SET is_active');
    expect(query.mock.calls[0][0]).not.toContain('DELETE');
    expect(audit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: 'BILLER_DISABLED', targetId: 'b1' }),
    );
  });

  it('reports a missing biller and writes no audit record', async () => {
    const { service, audit } = setup([[]]);

    await expect(service.setBillerActive('a', 'missing', true)).rejects.toThrow(
      'Biller not found',
    );
    expect(audit).not.toHaveBeenCalled();
  });

  it('adds a service with its input fields', async () => {
    const { service, query } = setup([[{ x: 1 }], [{ serviceId: 's1' }]]);

    await expect(service.createService('a', 'b1', gas)).resolves.toEqual({
      serviceId: 's1',
    });

    const inserted = query.mock.calls.map((call) => call[1]);
    expect(inserted).toContainEqual(['b1', 'Gas bill', 'WATER', '5.00', '10000.00']);
    expect(inserted).toContainEqual(['s1', 'accountNumber']);
  });

  it.each([
    [{ ...gas, serviceType: 'GAS' }, 'serviceType must be one of'],
    [{ ...gas, minimumAmount: '0' }, 'above zero'],
    [{ ...gas, minimumAmount: 'abc' }, 'numbers'],
    [{ ...gas, minimumAmount: '50', maximumAmount: '10' }, 'must not be below'],
    [{ ...gas, requiredFields: ['a', 'a'] }, 'unique'],
    [{ ...gas, name: '  ' }, 'name is required'],
  ])('rejects a bad service %#', async (input, message) => {
    const { service, query } = setup();

    const error = await service.createService('a', 'b1', input).catch((e) => e);

    expect(error).toBeInstanceOf(BillerAdminError);
    expect(error.message).toContain(message);
    expect(query).not.toHaveBeenCalled();
  });

  it('replaces the input fields when a service is edited', async () => {
    const { service, query } = setup([[{ service_id: 's1' }]]);

    await service.updateService('a', 's1', { ...gas, requiredFields: ['x', 'y'] });

    const sql = query.mock.calls.map((call) => call[0] as string);
    expect(sql.some((s) => s.includes('DELETE FROM required_input_fields'))).toBe(true);
    expect(sql.filter((s) => s.includes('INSERT INTO required_input_fields'))).toHaveLength(2);
  });
});
