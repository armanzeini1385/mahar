import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:5173';
const PORT = Number(process.env.QAPORT || 9223);
const OUT = path.resolve('qa-output');

const routes = [
  // Public storefront — anonymous.
  { path: '/', role: null, name: 'landing' },
  { path: '/catalog', role: null, name: 'catalog' },
  { path: '/product/J-01', role: null, name: 'product-detail' },
  { path: '/compare', role: null, name: 'compare' },
  { path: '/cart', role: null, name: 'cart' },
  { path: '/estimator', role: null, name: 'estimator' },
  { path: '/rfq', role: null, name: 'rfq-wizard' },
  { path: '/guides', role: null, name: 'guides' },
  { path: '/guide/select-ceiling-jack', role: null, name: 'guide-article' },
  { path: '/about', role: null, name: 'about' },
  { path: '/contact', role: null, name: 'contact' },
  { path: '/login', role: null, name: 'login' },
  { path: '/no-such-page', role: null, name: 'not-found' },
  // Buyer panel.
  { path: '/app', role: 'u-b1', name: 'buyer-dashboard' },
  { path: '/app/orders', role: 'u-b1', name: 'buyer-orders' },
  { path: '/app/orders/MK-042', role: 'u-b1', name: 'buyer-order-detail' },
  { path: '/app/rfq', role: 'u-b1', name: 'buyer-rfqs' },
  { path: '/app/rfq/RFQ-109', role: 'u-b1', name: 'buyer-rfq-detail' },
  { path: '/app/invoices', role: 'u-b1', name: 'buyer-invoices' },
  { path: '/app/credit', role: 'u-b1', name: 'buyer-credit' },
  { path: '/app/addresses', role: 'u-b1', name: 'buyer-addresses' },
  { path: '/app/support', role: 'u-b1', name: 'buyer-support' },
  { path: '/app/support/TK-231', role: 'u-b1', name: 'buyer-support-detail' },
  { path: '/app/favourites', role: 'u-b1', name: 'buyer-favourites' },
  { path: '/app/profile', role: 'u-b1', name: 'buyer-profile' },
  { path: '/app/settings', role: 'u-b1', name: 'buyer-settings' },
  // Ops console — super_admin sees the whole surface.
  { path: '/ops', role: 'u-admin', name: 'ops-command' },
  { path: '/ops/rfq', role: 'u-admin', name: 'ops-rfq-inbox' },
  { path: '/ops/rfq/RFQ-109', role: 'u-admin', name: 'ops-rfq-detail' },
  { path: '/ops/orders', role: 'u-admin', name: 'ops-orders' },
  { path: '/ops/orders/MK-042', role: 'u-admin', name: 'ops-order-detail' },
  { path: '/ops/products', role: 'u-admin', name: 'ops-products' },
  { path: '/ops/products/J-01', role: 'u-admin', name: 'ops-product-editor' },
  { path: '/ops/stock', role: 'u-admin', name: 'ops-stock' },
  { path: '/ops/customers', role: 'u-admin', name: 'ops-customers' },
  { path: '/ops/customers/c-ajsa', role: 'u-admin', name: 'ops-customer-detail' },
  { path: '/ops/crm', role: 'u-admin', name: 'ops-crm' },
  { path: '/ops/finance', role: 'u-admin', name: 'ops-finance' },
  { path: '/ops/support', role: 'u-admin', name: 'ops-support' },
  { path: '/ops/support/TK-231', role: 'u-admin', name: 'ops-support-detail' },
  { path: '/ops/content', role: 'u-admin', name: 'ops-content' },
  { path: '/ops/analytics', role: 'u-admin', name: 'ops-analytics' },
  { path: '/ops/automation', role: 'u-admin', name: 'ops-automation' },
  { path: '/ops/ai', role: 'u-admin', name: 'ops-ai' },
  { path: '/ops/team', role: 'u-admin', name: 'ops-team' },
  { path: '/ops/audit', role: 'u-admin', name: 'ops-audit' },
  { path: '/ops/settings', role: 'u-admin', name: 'ops-settings' },
  { path: '/ops/theme', role: 'u-admin', name: 'ops-theme' },
  // Restricted roles, to prove the panel degrades instead of blanking. Each one opens on the
  // desk its capabilities allow, which is where the console sends it after login.
  { path: '/ops/stock', role: 'u-wh', name: 'warehouse-home' },
  { path: '/ops/finance', role: 'u-fin', name: 'finance-home' },
  { path: '/ops/support', role: 'u-sup', name: 'support-home' }
];

const widths = [320, 360, 390, 414, 497, 640, 768, 1024, 1280, 1440, 1920, 2560];
const activeRoutes = process.env.ROUTES
  ? routes.filter((r) => process.env.ROUTES.split(',').includes(r.name))
  : routes;
const activeWidths = process.env.WIDTHS
  ? process.env.WIDTHS.split(',').map(Number)
  : widths;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  const res = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' });
  const target = await res.json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let id = 0;
  const pending = new Map();
  const errors = [];
  // Without this, a dead browser leaves every await unsettled and Node exits 0 with no report.
  ws.onclose = () => {
    for (const { reject } of pending.values()) reject(new Error('CDP connection closed'));
    pending.clear();
  };
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const detail = msg.params.exceptionDetails;
      const text = detail.exception?.description || detail.text || 'unknown';
      errors.push(text.split('\n').slice(0, 2).join(' ').slice(0, 220));
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const callId = ++id;
      pending.set(callId, { resolve, reject });
      ws.send(JSON.stringify({ id: callId, method, params }));
    });
  return { send, close: () => ws.close(), takeErrors: () => errors.splice(0, errors.length) };
}

const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    // One profile per debug port: two matrix runs sharing a profile make Chrome refuse the
    // second bind, and both runs then measure the same browser and corrupt each other.
    '--user-data-dir=' + path.join(os.tmpdir(), `mahar-qa-chrome-${PORT}`),
    '--no-first-run',
    '--disable-gpu',
    '--hide-scrollbars',
    'about:blank'
  ],
  { stdio: 'ignore' }
);

try {
  await mkdir(OUT, { recursive: true });
  const health = await fetch(BASE).catch(() => null);
  if (!health?.ok) throw new Error(`Dev server is not reachable at ${BASE}`);
  // Another project's vite can answer on the same port, so prove it is MAHAR before measuring it.
  const served = await health.text();
  const servedTitle = served.match(/<title>([^<]*)<\/title>/i)?.[1] ?? '';
  if (!servedTitle.includes('مهار')) {
    throw new Error(`${BASE} serves "${servedTitle}" instead of MAHAR — wrong dev server, results would be meaningless`);
  }
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      await fetch(`http://127.0.0.1:${PORT}/json/version`);
      break;
    } catch {
      await wait(250);
    }
  }
  const cdp = await connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }]
  });

  const results = [];
  let activeUser = null;

  const signIn = async (role) => {
    if (!role || role === activeUser) return;
    await cdp.send('Page.navigate', { url: `${BASE}/login` });
    await wait(700);
    await cdp.send('Runtime.evaluate', {
      expression: `(() => { const raw = JSON.parse(localStorage.getItem('mahar-db') || '{}'); raw.state = raw.state || {}; raw.state.currentUserId = '${role}'; localStorage.setItem('mahar-db', JSON.stringify(raw)); })()`
    });
    activeUser = role;
  };

  // Routes are lazy()-imported: the first visit compiles the chunk, so an unwarmed
  // pass reports cold-start blanks as INVALID pages. Warm every route once first.
  if (process.env.WARMUP !== '0') {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    for (const route of activeRoutes) {
      await signIn(route.role);
      await cdp.send('Page.navigate', { url: `${BASE}${route.path}` });
      await wait(260);
    }
    cdp.takeErrors();
  }

  for (const width of activeWidths) {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width,
      height: width < 768 ? 844 : 900,
      deviceScaleFactor: 1,
      mobile: width < 768
    });

    for (const route of activeRoutes) {
      await signIn(route.role);
      await cdp.send('Page.navigate', { url: `${BASE}${route.path}` });
      await wait(route.path === '/' ? 1500 : 900);
      const errors = cdp.takeErrors();
      if (process.env.SCROLL_BOTTOM === '1') {
        await cdp.send('Runtime.evaluate', { expression: 'window.scrollTo(0, document.documentElement.scrollHeight);' });
        await wait(350);
      }

      const probe = await cdp.send('Runtime.evaluate', {
        returnByValue: true,
        expression: `(() => {
          const iw = innerWidth;
          const offenders = [];
          for (const el of document.querySelectorAll('body *')) {
            const r = el.getBoundingClientRect();
            if (r.width <= 0 || r.height <= 0) continue;
            const style = getComputedStyle(el);
            // Decorative full-bleed overlays (mesh, grid background) stretch to the scroll width of a
            // transformed page-transition wrapper, so they report every overflow as their own fault.
            if (style.position === 'fixed' && (style.visibility === 'hidden' || style.pointerEvents === 'none')) continue;
            let clipped = false;
            for (let parent = el.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
              const ps = getComputedStyle(parent);
              if (/(hidden|auto|scroll|clip)/.test(ps.overflowX)) { clipped = true; break; }
            }
            if (clipped) continue;
            if (r.right > iw + 1 || r.left < -1) {
              offenders.push({
                tag: el.tagName.toLowerCase(),
                cls: String(el.className || '').slice(0, 120),
                right: Math.round(r.right),
                left: Math.round(r.left),
                w: Math.round(r.width)
              });
            }
          }
          return {
            url: location.pathname,
            title: document.title,
            width: iw,
            innerHeight,
            scrollWidth: document.documentElement.scrollWidth,
            bodyScrollWidth: document.body.scrollWidth,
            h1: document.querySelector('h1')?.innerText?.slice(0, 80) || '',
            bodyText: document.body.innerText.trim().slice(0, 80),
            errorPage: /can.t be reached|refused to connect|ERR_CONNECTION/i.test(document.body.innerText),
            widest: [...document.querySelectorAll('body *')]
              .map((el) => ({ el, r: el.getBoundingClientRect() }))
              .filter(({ el, r }) => r.right > ${width} + 1 && getComputedStyle(el).position !== 'fixed')
              .sort((a, b) => b.r.right - a.r.right)
              .slice(0, 12)
              .map(({ el, r }) => ({ tag: el.tagName.toLowerCase(), cls: String(el.className || '').slice(0, 160), w: Math.round(r.width), left: Math.round(r.left), right: Math.round(r.right), sw: el.scrollWidth, cw: el.clientWidth })),
            wideItems: [...document.querySelectorAll('body *')]
              .map((el) => ({ el, r: el.getBoundingClientRect(), s: getComputedStyle(el) }))
              .filter(({ el, r, s }) => r.width > ${width} * 0.9 && r.width < ${width} * 1.25 && r.right > ${width} + 1 && s.position !== 'fixed')
              .slice(0, 20)
              .map(({ el, r }) => ({ tag: el.tagName.toLowerCase(), cls: String(el.className || '').slice(0, 120), w: Math.round(r.width), left: Math.round(r.left), right: Math.round(r.right) })),
            wide: [...document.querySelectorAll('body *')]
              .map((el) => ({ el, r: el.getBoundingClientRect(), s: getComputedStyle(el) }))
              .filter(({ el }) => el.scrollWidth > el.clientWidth + 1)
              .sort((a, b) => b.el.scrollWidth - b.el.clientWidth - (a.el.scrollWidth - a.el.clientWidth))
              .slice(0, 20)
              .map(({ el, s }) => ({ tag: el.tagName.toLowerCase(), cls: String(el.className || '').slice(0, 120), sw: el.scrollWidth, cw: el.clientWidth, ox: s.overflowX, txt: (el.innerText || '').trim().slice(0, 40) })),
            offenders: offenders.slice(0, 8)
          };
        })()`
      });
      const data = probe.result.value;
      const row = { ...data, emulated: width, route: route.name, path: route.path, errors };
      // A guarded route that bounced to /login renders a real, healthy page — of the wrong route.
      // Counting it as checked would report an untested panel as clean, so it is invalid instead.
      row.bounced = Boolean(route.role) && data.url === '/login';
      row.valid = !data.errorPage && data.bodyText.length > 12 && errors.length === 0 && !row.bounced;
      row.overflow = data.scrollWidth > width + 1;
      results.push(row);

      if ([390, 768, 1440].includes(width) && ['landing', 'catalog', 'product-detail', 'estimator', 'rfq-wizard', 'buyer-dashboard', 'buyer-order-detail', 'ops-command', 'ops-rfq-detail', 'ops-finance', 'ops-theme'].includes(route.name)) {
        const shot = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
        await writeFile(path.join(OUT, `${width}-${route.name}.png`), Buffer.from(shot.data, 'base64'));
      }
    }
  }

  const crashed = results.filter((r) => r.errors.length);
  const overflows = results.filter((r) => r.valid && (r.overflow || r.offenders.length));
  const invalid = results.filter((r) => !r.valid);
  await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ results, overflows, invalid }, null, 2));
  console.log(`checked ${results.length} page/width combinations`);
  console.log(`invalid/blank pages: ${invalid.length}`);
  console.log(`pages bounced to /login: ${results.filter((r) => r.bounced).length}`);
  console.log(`pages with runtime errors: ${crashed.length}`);
  for (const o of crashed.slice(0, 12)) {
    console.log(`ERROR ${o.emulated}px ${o.route} (${o.path}): ${o.errors[0]}`);
  }
  for (const o of invalid.slice(0, 20)) {
    console.log(`INVALID ${o.emulated}px ${o.route} (${o.path}) innerWidth=${o.width}: ${o.bodyText}`);
  }
  console.log(`overflow issues: ${overflows.length}`);
  for (const o of overflows.slice(0, 40)) {
    console.log(`${o.emulated}px ${o.route}: scroll=${o.scrollWidth} inner=${o.width} offenders=${o.offenders.map((x) => x.tag + '.' + x.cls).join(' || ')}`);
  }
  cdp.close();
} finally {
  chrome.kill();
}
