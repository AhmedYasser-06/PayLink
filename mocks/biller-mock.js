// One mock server for all three billers, chosen by the BILLER variable.
// Make it fail on purpose: POST /control {"mode":"ok|refuse|slow|error"}
const http = require('node:http');
const { createHmac } = require('node:crypto');

const BILLER = process.env.BILLER;
let mode = process.env.MODE || 'ok';
const payments = new Map(); // by PayLink reference

const tag = (xml, name) =>
  new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml)?.[1];
const result = (content) => `<Result>${content}</Result>`;

function electroco(method, path, body, headers) {
  const expected = createHmac('sha256', process.env.ELECTROCO_SECRET || '')
    .update(`${method}\n${path}\n${body}`)
    .digest('hex');
  if (headers['x-signature'] !== expected) return [401, {}];

  if (method === 'GET' && path.startsWith('/v2/bills/')) {
    return [200, { due_piasters: 35000 }];
  }
  if (method === 'POST' && path === '/v2/payments') {
    const { payment_ref: reference } = JSON.parse(body);
    if (!payments.has(reference)) {
      payments.set(
        reference,
        mode === 'refuse'
          ? { result: 'DECLINED', message: 'Refused by mock' }
          : { result: 'SUCCESS', txn_id: `E-${reference}` },
      );
    }
    return [200, payments.get(reference)];
  }
  const found = payments.get(decodeURIComponent(path.split('/')[3] ?? ''));
  return found ? [200, found] : [404, {}];
}

function aquaco(method, path, body) {
  if (body.startsWith('<GetBillRequest>')) {
    return [200, result('<AmountDue>120.00</AmountDue>')];
  }
  const reference = tag(body, 'Ref');
  if (body.startsWith('<PayBillRequest>') && !payments.has(reference)) {
    const tooHigh = mode === 'refuse' || Number(tag(body, 'Value')) > 120;
    payments.set(
      reference,
      result(
        tooHigh
          ? '<Code>51</Code>'
          : `<Code>00</Code><Receipt>A-${reference}</Receipt>`,
      ),
    );
  }
  return [200, payments.get(reference) ?? result('<Code>99</Code>')];
}

function topupnet(method, path, body) {
  if (method === 'POST' && path === '/topups') {
    const { reference } = JSON.parse(body);
    const requestId = `T-${reference}`;
    if (!payments.has(reference)) {
      const status = mode === 'refuse' ? 'failed' : 'success';
      payments.set(reference, { status, requestId });
      setTimeout(
        () => callback({ reference, requestId, status }),
        Number(process.env.CALLBACK_DELAY_MS || 5000),
      );
    }
    return [200, { status: 'accepted', requestId }];
  }
  const found = payments.get(decodeURIComponent(path.split('/')[2] ?? ''));
  return found ? [200, found] : [404, {}];
}

function callback(message) {
  if (!process.env.CALLBACK_URL) return;
  fetch(process.env.CALLBACK_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Callback-Secret': process.env.CALLBACK_SECRET,
    },
    body: JSON.stringify(message),
  }).catch((error) => console.error('Callback failed:', error.message));
}

const handler = { electroco, aquaco, topupnet }[BILLER];
if (!handler) throw new Error('Set BILLER to electroco, aquaco or topupnet');

http
  .createServer((request, response) => {
    let body = '';
    request.on('data', (chunk) => (body += chunk));
    request.on('end', () => {
      const send = ([status, data]) => {
        response.writeHead(status, {
          'Content-Type':
            typeof data === 'string' ? 'text/xml' : 'application/json',
        });
        response.end(typeof data === 'string' ? data : JSON.stringify(data));
      };
      try {
        if (request.url === '/control') {
          mode = JSON.parse(body).mode;
          return send([200, { mode }]);
        }
        if (mode === 'error') return send([500, {}]);
        const answer = handler(request.method, request.url, body, request.headers);
        // Longer than PayLink's 10-second timeout.
        setTimeout(() => send(answer), mode === 'slow' ? 12000 : 0);
      } catch {
        send([400, {}]);
      }
    });
  })
  .listen(Number(process.env.PORT || 4000), () =>
    console.log(`${BILLER} mock is running`),
  );
