import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

/**
 * Single-route overflow diagnostic.
 *
 *   OVROUTE=/estimator OVW=320 node scripts/overflow-probe.mjs
 *
 * In an RTL document the spill goes LEFT, so a probe that only looks for boxes past
 * the right edge reports a broken page as clean. Both edges are checked here, and a
 * box inside a scroll container is excluded because that container is what contains it.
 */
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:5317';
const PORT = Number(process.env.OVPORT || 9229);
const WIDTH = Number(process.env.OVW || 320);
const ROUTE = process.env.OVROUTE || '/product/J-01';
const USER = process.env.OVUSER || 'u-b1';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--user-data-dir=' + path.join(os.tmpdir(), 'mahar-ov-chrome'),
    '--no-first-run',
    '--disable-gpu',
    'about:blank',
  ],
  { stdio: 'ignore' },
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
      }),
  };
}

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
  // mobile:false keeps the layout viewport equal to the emulated width. With mobile:true an
  // overflowing page triggers shrink-to-fit, innerWidth drops, and every measurement compares
  // boxes against a viewport that the bug itself resized.
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: 900, deviceScaleFactor: 1, mobile: false });

  // Seed the session on the app's own origin: localStorage written on about:blank belongs to
  // nowhere, so guarded routes silently bounce to /login and the probe measures that page.
  await cdp.send('Page.navigate', { url: BASE + '/login' });
  await wait(1500);
  const seeded = await evalJs(`(() => {
    try {
      const raw = JSON.parse(localStorage.getItem('mahar-db') || '{}');
      if (!raw.state) return 'no-envelope';
      raw.state.currentUserId = ${JSON.stringify(USER)};
      localStorage.setItem('mahar-db', JSON.stringify(raw));
      return 'ok';
    } catch (e) { return 'err:' + e.message; }
  })()`);
  if (seeded !== 'ok') console.log(`seed=${seeded} — guarded routes will bounce to /login`);

  await cdp.send('Page.navigate', { url: BASE + ROUTE });
  await wait(2400);

  const out = await evalJs(`(() => {
    const short = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + '.' + Array.from(el.classList).slice(0, 6).join('.');
    const clipper = (el) => {
      for (let q = el.parentElement; q && q !== document.body; q = q.parentElement) {
        const ox = getComputedStyle(q).overflowX;
        if (ox !== 'visible') return short(q) + ' ox=' + ox;
      }
      return null;
    };
    const spill = [];
    document.querySelectorAll('body *').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      const cs = getComputedStyle(el);
      if (cs.position === 'fixed' && (cs.visibility === 'hidden' || cs.pointerEvents === 'none')) return;
      const over = r.right > innerWidth + 1 ? 'right' : r.left < -1 ? 'left' : null;
      if (!over) return;
      const by = clipper(el);
      if (by) return;
      spill.push({ side: over, at: over === 'right' ? Math.round(r.right) : Math.round(r.left), sel: short(el) });
    });
    return {
      landed: location.pathname,
      doc: { innerWidth, scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth },
      spill,
    };
  })()`);

  if (process.env.OVJSON === '1') console.log(JSON.stringify(out, null, 1));
  else {
    const { doc, spill, landed } = out;
    console.log(`${ROUTE} at ${WIDTH}px → landed on ${landed}`);
    console.log(`innerWidth=${doc.innerWidth} clientWidth=${doc.clientWidth} scrollWidth=${doc.scrollWidth} → ${
      doc.scrollWidth > doc.clientWidth + 1 ? `OVERFLOW by ${doc.scrollWidth - doc.clientWidth}px` : 'clean'
    }`);
    if (!spill.length) console.log('unclipped boxes past either edge: none');
    else {
      console.log(`unclipped boxes past either edge: ${spill.length}`);
      for (const s of spill.slice(0, 20)) console.log(`  ${s.side.padEnd(5)} ${String(s.at).padStart(6)}  ${s.sel}`);
    }
  }
  cdp.close();
} finally {
  chrome.kill();
}
