// Tiny PayLink client. Usage: npx tsx src/index.ts <command> [args]
const baseUrl = (process.env.PAYLINK_URL ?? 'http://localhost:3000').replace(/\/+$/, '');

const usage = `Usage: npx tsx src/index.ts <command> [args]

Commands:
  health                       GET  /health
  settings                     GET  /settings
  set-setting <key> <value>    PUT  /settings/:key  (actor from PAYLINK_ACTOR, default admin)
  audit <entityId>             GET  /audit?entityId=ID
  notifications <recipientId>  GET  /notifications?recipientId=ID

Base URL: PAYLINK_URL (default http://localhost:3000)`;

async function call(method: 'GET' | 'PUT', path: string, body?: unknown): Promise<void> {
  const headers: Record<string, string> = { 'x-actor-id': process.env.PAYLINK_ACTOR ?? 'admin' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(baseUrl + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let out = text;
  try {
    out = JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    // not JSON: print as-is
  }
  console.log(out);
  if (!res.ok) {
    console.error(`HTTP ${res.status} ${res.statusText}`);
    process.exitCode = 1;
  }
}

function need(arg: string | undefined, name: string): string {
  if (!arg) {
    console.error(`Missing <${name}>.\n\n${usage}`);
    process.exit(2);
  }
  return arg;
}

// Money and rates stay decimal strings ("2.50"), never JS numbers; counts, arrays and the promotion
// object are sent as JSON, matching the type the server already holds for that key.
async function parseValue(key: string, raw: string): Promise<unknown> {
  const res = await fetch(`${baseUrl}/settings`);
  const current = res.ok ? ((await res.json()) as Record<string, unknown>)[key] : undefined;
  if (current === undefined || typeof current === 'string') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return raw; // the server rejects it with a 400 and a clear message
  }
}

const [cmd, a, b] = process.argv.slice(2);
const q = encodeURIComponent;

try {
  switch (cmd) {
    case 'health':
      await call('GET', '/health');
      break;
    case 'settings':
      await call('GET', '/settings');
      break;
    case 'set-setting':
      await call('PUT', `/settings/${q(need(a, 'key'))}`, { value: await parseValue(need(a, 'key'), need(b, 'value')) });
      break;
    case 'audit':
      await call('GET', `/audit?entityId=${q(need(a, 'entityId'))}`);
      break;
    case 'notifications':
      await call('GET', `/notifications?recipientId=${q(need(a, 'recipientId'))}`);
      break;
    default:
      console.log(usage);
      process.exitCode = cmd ? 2 : 0;
  }
} catch (err) {
  console.error(`Cannot reach ${baseUrl}: ${(err as Error).message}`);
  process.exitCode = 1;
}
