import { mountConnection } from './screens/connection.js';
import { mountStatus, PendingStatusGate, type StatusResponse } from './screens/status.js';

/** The application is served by the approved local HTTPS gateway; it contains no credentials. */
export function startTvApp(root: HTMLElement, request: typeof fetch = fetch): () => void {
  const connectionRoot = document.createElement('section');
  const statusRoot = document.createElement('section');
  root.replaceChildren(connectionRoot, statusRoot);
  let alive = true;
  let polling = false;
  const pending = new PendingStatusGate();
  const getStatus = async (): Promise<StatusResponse> => {
    const response = await request('/status', { method: 'GET', cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error('Status unavailable');
    return await response.json() as StatusResponse;
  };
  const connection = mountConnection(connectionRoot, async (action, key) => {
    const generation = pending.begin(action);
    try {
    const response = await request(`/${action}`, { method: 'POST', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(20000), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idempotencyKey: key }) });
    if (!response.ok) throw new Error('Control unavailable');
    const operation = await response.json() as { revision: number; operationId: string; status: string };
    pending.accept(generation, operation);
    await refresh();
    } catch (error) { pending.fail(generation); throw error; }
  });
  const status = mountStatus(statusRoot, getStatus, (value, now) => pending.display(value, now));
  async function refresh() {
    if (polling || !alive) return;
    polling = true;
    try { const result = await getStatus(); if (alive) connection.show(pending.display(result, Date.now())); }
    catch { if (alive) connection.show({ state: 'error', region: 'South India', health: 'unavailable', confirmed: false, confirmationAgeSeconds: null, recovery: 'Check the gateway and retry.' }); }
    finally { polling = false; }
  }
  const navigate = (event: KeyboardEvent) => {
    if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(event.key)) return;
    const controls = Array.from(root.querySelectorAll('button'));
    const index = controls.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0 || !controls.length) return;
    event.preventDefault();
    controls[(index + (event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1) + controls.length) % controls.length]?.focus();
  };
  root.addEventListener('keydown', navigate);
  void refresh(); void status.refresh();
  const timer = setInterval(() => { void refresh(); void status.refresh(); }, 10000);
  return () => { alive = false; clearInterval(timer); root.removeEventListener('keydown', navigate); connection.destroy(); status.destroy(); root.replaceChildren(); };
}

/** Accept only an origin, never credentials, path, query or fragment. */
export function gatewayLaunchUrl(value: string): string {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('Enter a trusted HTTPS gateway origin.');
  return url.origin + '/';
}

if (typeof document !== 'undefined') {
  const root = document.getElementById('app');
  if (root && window.location.protocol === 'https:') startTvApp(root);
  else if (root) {
    const form = document.createElement('form');
    const label = document.createElement('label'); label.textContent = 'Trusted gateway HTTPS address';
    const address = document.createElement('input'); address.type = 'url'; address.required = true;
    const submit = document.createElement('button'); submit.type = 'submit'; submit.textContent = 'Open VPN companion';
    const error = document.createElement('p'); error.setAttribute('role', 'status');
    label.append(address); form.append(label, submit, error); root.replaceChildren(form);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      try { window.location.assign(gatewayLaunchUrl(address.value)); }
      catch { error.textContent = 'Enter a trusted HTTPS gateway address.'; }
    });
  }
}
