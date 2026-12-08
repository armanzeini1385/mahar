import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

/**
 * Operations-console access probe: proves each staff role can only reach the desks its
 * capabilities cover, by URL and not only by the sidebar.
 *
 *   BASE_URL=http://127.0.0.1:5317 node scripts/access-probe.mjs
 *
 * Expectations below are written out by hand from the capability model on purpose: restating
 * them from src/lib/mahar.ts would only prove the probe agrees with the code it reads.
 */
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:5317';
const PORT = Number(process.env.APPORT || 9234);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const HOME = {
  'u-admin': '/ops',
  'u-ops': '/ops',
  'u-sales': '/ops',
  'u-tech': '/ops/rfq',
  'u-wh': '/ops/stock',
  'u-fin': '/ops/finance',
  'u-sup': '/ops/support',
  'u-con': '/ops/content'
};

const DESKS = [
  '/ops',
  '/ops/rfq',
  '/ops/orders',
  '/ops/products',
  '/ops/stock',
  '/ops/customers',
  '/ops/crm',
  '/ops/finance',
  '/ops/support',
  '/ops/content',
  '/ops/analytics',
  '/ops/automation',
  '/ops/ai',
  '/ops/team',
  '/ops/audit',
  '/ops/settings',
  '/ops/theme'
];

const CAPS = {
  '/ops': 'analytics.view',
  '/ops/rfq': 'rfq.view',
  '/ops/orders': 'order.view',
  '/ops/products': 'catalog.view',
  '/ops/stock': 'stock.view',
  '/ops/customers': 'customer.view',
  '/ops/crm': 'customer.view',
  '/ops/finance': 'invoice.view',
  '/ops/support': 'ticket.view',
  '/ops/content': 'content.view',
  '/ops/analytics': 'analytics.view',
  '/ops/automation': 'automation.view',
  '/ops/ai': 'ai.control',
  '/ops/team': 'team.manage',
  '/ops/audit': 'audit.view',
  '/ops/settings': 'settings.view',
  '/ops/theme': 'settings.view'
};

const GRANTS = {
  'u-admin': Object.values(CAPS),
  'u-ops': ['analytics.view', 'rfq.view', 'order.view', 'catalog.view', 'stock.view', 'customer.view', 'invoice.view', 'ticket.view', 'content.view', 'automation.view', 'audit.view', 'settings.view'],
  'u-sales': ['analytics.view', 'rfq.view', 'order.view', 'catalog.view', 'stock.view', 'customer.view', 'invoice.view', 'ticket.view', 'settings.view'],
  'u-tech': ['rfq.view', 'order.view', 'catalog.view', 'stock.view', 'customer.view', 'ticket.view', 'content.view', 'settings.view'],
  'u-wh': ['rfq.view', 'order.view', 'catalog.view', 'stock.view', 'settings.view'],
  'u-fin': ['analytics.view', 'order.view', 'catalog.view', 'customer.view', 'invoice.view', 'ticket.view', 'settings.view'],
  'u-sup': ['rfq.view', 'order.view', 'catalog.view', 'customer.view', 'ticket.view', 'content.view', 'settings.view'],
  'u-con': ['rfq.view', 'catalog.view', 'content.view', 'settings.view']
};

const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--user-data-dir=' + path.join(os.tmpdir(), 'mahar-access-chrome'),
    '--no-first-run',
    '--disable-gpu',
    'about:blank'
  ],
  { stdio: 'ignore' }
);

async function connect() {
  for (let i = 0; i < 40; i += 1) {
    try {
      await fetch(`http://127.0.0.1:${PORT}/json/version`);
      break;
    } catch {
      await wait(250);
    }
  }
  const target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    }
  };
  return {
    close: () => ws.close(),
    send: (method, params = {}) =>
      new Promise((resolve, reject) => {
        const callId = ++id;
        pending.set(callId, { resolve, reject });
        ws.send(JSON.stringify({ id: callId, method, params }));
      })
  };
}

let failures = 0;
let checks = 0;

try {
  const health = await fetch(BASE).catch(() => null);
  if (!health?.ok) throw new Error('dev server unreachable at ' + BASE);
  const html = await health.text();
  if (!/<title>[^<]*مهار/i.test(html)) throw new Error('wrong dev server at ' + BASE);

  const cdp = await connect();
  const evalJs = async (expression) => {
    const out = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    return out.result?.value;
  };
  await cdp.send('Page.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

  for (const [user, granted] of Object.entries(GRANTS)) {
    await cdp.send('Page.navigate', { url: BASE + '/login' });
    await wait(1200);
    const seeded = await evalJs(`(() => {
      try {
        const raw = JSON.parse(localStorage.getItem('mahar-db') || '{}');
        raw.state = raw.state || {};
        raw.state.currentUserId = ${JSON.stringify(user)};
        localStorage.setItem('mahar-db', JSON.stringify(raw));
        return 'ok';
      } catch (e) { return 'err:' + e.message; }
    })()`);
    if (seeded !== 'ok') throw new Error(`could not seed ${user}: ${seeded}`);

    for (const desk of DESKS) {
      await cdp.send('Page.navigate', { url: BASE + desk });
      await wait(700);
      const landed = await evalJs('location.pathname');
      const h1 = await evalJs("document.querySelector('h1')?.innerText?.slice(0,40) || ''");
      const allowed = granted.includes(CAPS[desk]);
      const expected = allowed ? desk : HOME[user];
      checks += 1;
      if (landed !== expected) {
        failures += 1;
        console.log(`FAIL ${user} ${desk} → ${landed} (expected ${expected}) [${h1}]`);
      } else if (process.env.VERBOSE === '1') {
        console.log(`ok   ${user} ${desk} → ${landed}${allowed ? '' : ' (blocked)'}`);
      }

      // A desk the role may open must not offer links to desks it may not.
      if (allowed) {
        const dead = await evalJs(`(() => {
          const caps = ${JSON.stringify(CAPS)};
          const granted = ${JSON.stringify(granted)};
          const out = [];
          for (const a of document.querySelectorAll('a[href^="/ops"]')) {
            const parts = a.getAttribute('href').split('/');
            const base = parts[2] ? '/ops/' + parts[2] : '/ops';
            if (caps[base] && !granted.includes(caps[base])) out.push(base + ' «' + (a.innerText || '').trim().slice(0, 24) + '»');
          }
          return out;
        })()`);
        checks += 1;
        if (dead?.length) {
          failures += 1;
          console.log(`FAIL ${user} at ${desk} offers forbidden links: ${dead.join(', ')}`);
        }
      }
    }

    // Staff must not read the buyer panel either.
    await cdp.send('Page.navigate', { url: BASE + '/app/invoices' });
    await wait(700);
    const buyerLeak = await evalJs('location.pathname');
    checks += 1;
    if (buyerLeak === '/app/invoices') {
      failures += 1;
      console.log(`FAIL ${user} reached the buyer panel at /app/invoices`);
    }
  }

  // A buyer must stay out of the console entirely.
  await cdp.send('Page.navigate', { url: BASE + '/login' });
  await wait(900);
  await evalJs(`(() => { const raw = JSON.parse(localStorage.getItem('mahar-db') || '{}'); raw.state = raw.state || {}; raw.state.currentUserId = 'u-b1'; localStorage.setItem('mahar-db', JSON.stringify(raw)); })()`);
  await cdp.send('Page.navigate', { url: BASE + '/ops/audit' });
  await wait(800);
  const buyerOps = await evalJs('location.pathname');
  checks += 1;
  if (buyerOps !== '/app') {
    failures += 1;
    console.log(`FAIL buyer at /ops/audit landed on ${buyerOps}`);
  }

  console.log(`${checks - failures}/${checks} access checks as expected`);
  cdp.close();
  process.exitCode = failures ? 1 : 0;
} finally {
  chrome.kill();
}
