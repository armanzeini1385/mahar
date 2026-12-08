import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:5173';
const PORT = 9225;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--user-data-dir=' + path.join(os.tmpdir(), 'mahar-modal-chrome'),
    '--no-first-run',
    '--disable-gpu',
    'about:blank'
  ],
  { stdio: 'ignore' }
);

try {
  const health = await fetch(BASE).catch(() => null);
  if (!health?.ok) throw new Error('dev server unreachable');
  const servedHtml = await health.text();
  if (!servedHtml.includes('مهار')) throw new Error(`${BASE} serves something other than MAHAR`);
  for (let i = 0; i < 40; i += 1) {
    try {
      await fetch(`http://127.0.0.1:${PORT}/json/version`);
      break;
    } catch {
      await wait(250);
    }
  }
  const res = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' });
  const target = await res.json();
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
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const callId = ++id;
      pending.set(callId, { resolve, reject });
      ws.send(JSON.stringify({ id: callId, method, params }));
    });
  const evalJs = async (expression) => {
    const out = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    return out.result.value;
  };

  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: `${BASE}/login` });
  await wait(900);
  await evalJs(
    `(() => { const raw = JSON.parse(localStorage.getItem('mahar-db') || '{}'); raw.state = raw.state || {}; raw.state.currentUserId = 'u-admin'; localStorage.setItem('mahar-db', JSON.stringify(raw)); })()`
  );
  await send('Page.navigate', { url: `${BASE}/ops/customers` });
  await wait(1400);

  const opened = await evalJs(`(async () => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) => b.innerText.includes('شرکت جدید'));
    if (!btn) return { error: 'add button not found', buttons: Array.from(document.querySelectorAll('button')).slice(0, 12).map((b) => b.innerText.trim().slice(0, 30)) };
    btn.click();
    await new Promise((r) => setTimeout(r, 450));
    const dialog = document.querySelector('[role="dialog"]');
    const active = document.activeElement;
    return {
      dialog: Boolean(dialog),
      focusInside: Boolean(dialog && active && dialog.contains(active)),
      bodyOverflow: document.body.style.overflow,
      backdrop: Boolean(document.querySelector('.overlay-backdrop'))
    };
  })()`);
  console.log('OPEN', JSON.stringify(opened));

  const escaped = await evalJs(`(async () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await new Promise((r) => setTimeout(r, 450));
    return {
      dialog: Boolean(document.querySelector('[role="dialog"]')),
      bodyOverflow: document.body.style.overflow || '(empty)',
      focusRestored: document.activeElement?.tagName?.toLowerCase() ?? '(none)'
    };
  })()`);
  console.log('ESCAPE', JSON.stringify(escaped));

  const backdrop = await evalJs(`(async () => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) => b.innerText.includes('شرکت جدید'));
    btn?.click();
    await new Promise((r) => setTimeout(r, 450));
    const openBefore = Boolean(document.querySelector('[role="dialog"]'));
    document.querySelector('.overlay-backdrop')?.click();
    await new Promise((r) => setTimeout(r, 450));
    return { openBefore, dialogAfterBackdrop: Boolean(document.querySelector('[role="dialog"]')), bodyOverflow: document.body.style.overflow || '(empty)' };
  })()`);
  console.log('BACKDROP', JSON.stringify(backdrop));

  ws.close();
} finally {
  chrome.kill();
}
