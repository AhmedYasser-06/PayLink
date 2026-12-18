// k6 load test for PayLink payments. See loadtest/README.md.
import http from 'k6/http';
import exec from 'k6/execution';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

const BASE = __ENV.BASE_URL || 'http://localhost:3000';
const RATE = Number(__ENV.RATE || 100);
const DURATION = __ENV.DURATION || '60s';
// The velocity rule allows 5 payments a minute per account, so the load is
// spread over enough accounts that no account reaches 6 in a minute.
const ACCOUNTS = Number(__ENV.ACCOUNTS || 1300);
// With OUTAGE set, a part of the payments goes to AquaCo while it is down.
const OUTAGE_RATE = Number(__ENV.OUTAGE_RATE || 0);

const ELECTROCO = {
  billerId: '10000000-0000-4000-8000-000000000001',
  serviceId: '20000000-0000-4000-8000-000000000001',
  billInputs: { meterNumber: '123' },
};
const AQUACO = {
  billerId: '10000000-0000-4000-8000-000000000002',
  serviceId: '20000000-0000-4000-8000-000000000002',
  billInputs: { customerNumber: '456' },
};

const statuses = new Counter('payment_status');

const scenarios = {
  electroco: {
    executor: 'constant-arrival-rate',
    rate: RATE - OUTAGE_RATE,
    timeUnit: '1s',
    duration: DURATION,
    preAllocatedVUs: 300,
    maxVUs: 1000,
    exec: 'payElectroCo',
  },
};
if (OUTAGE_RATE > 0) {
  scenarios.aquaco = {
    executor: 'constant-arrival-rate',
    rate: OUTAGE_RATE,
    timeUnit: '1s',
    duration: DURATION,
    preAllocatedVUs: 200,
    maxVUs: 400,
    exec: 'payAquaCo',
  };
}

export const options = {
  setupTimeout: '15m',
  scenarios,
  thresholds: {
    'http_req_failed{scenario:electroco}': ['rate<0.01'],
    'http_req_duration{scenario:electroco}': ['p(95)<1000'],
  },
};

const json = { headers: { 'content-type': 'application/json' } };

// Registers the customers, logs them in and tops up their wallets.
export function setup() {
  const run = Date.now();
  const users = [];
  for (let start = 0; start < ACCOUNTS; start += 50) {
    const batch = [];
    for (let i = start; i < Math.min(start + 50, ACCOUNTS); i += 1) {
      batch.push({ i, email: `load-${run}-${i}@test.local` });
    }
    const call = (method, path, body, token) => ({
      method,
      url: `${BASE}${path}`,
      body: JSON.stringify(body),
      params: {
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
      },
    });
    const passcode = 'load test passcode';
    const created = http.batch(
      batch.map(({ email }) =>
        call('POST', '/accounts', {
          fullName: 'Load test',
          phoneNumber: '01000000000',
          email,
          passcode,
        }),
      ),
    );
    const logins = http.batch(
      batch.map(({ email }) =>
        call('POST', '/accounts/login', { email, passcode }),
      ),
    );
    const batchTokens = logins.map((response) => response.json('token'));
    const ids = created.map((response) => response.json('id'));
    http.batch(
      batchTokens.map((token) =>
        call('POST', '/wallet/top-ups', { amount: '1000.00', cardLast4: '1234' }, token),
      ),
    );
    users.push(...batchTokens.map((token, k) => ({ token, id: ids[k] })));
  }
  if (users.some((user) => !user.token || !user.id)) {
    throw new Error('Setup could not register and log in every account');
  }
  return { users };
}

function pay(data, biller) {
  // Spread over all accounts in turn, so each account pays about every
  // ACCOUNTS / RATE seconds.
  const n = exec.scenario.iterationInTest;
  const offset = biller === AQUACO ? Math.floor(ACCOUNTS / 2) : 0;
  const user = data.users[(n + offset) % data.users.length];
  const response = http.post(
    `${BASE}/payments`,
    JSON.stringify({
      beneficiaryAccountId: user.id,
      billerId: biller.billerId,
      serviceId: biller.serviceId,
      billInputs: biller.billInputs,
      amount: '10.00',
      confirmedTotal: '12.50',
    }),
    {
      headers: {
        ...json.headers,
        authorization: `Bearer ${user.token}`,
        'idempotency-key': `${exec.scenario.name}-${n}-${Date.now()}`,
      },
    },
  );
  const status = response.status === 200 ? response.json('status') : `HTTP ${response.status}`;
  statuses.add(1, { biller: exec.scenario.name, status });
  return { response, status };
}

export function payElectroCo(data) {
  const { response, status } = pay(data, ELECTROCO);
  check(response, { 'ElectroCo payment completed': () => status === 'Completed' });
}

export function payAquaCo(data) {
  const { status } = pay(data, AQUACO);
  check(null, { 'AquaCo payment kept as Unknown': () => status === 'Unknown' });
}
