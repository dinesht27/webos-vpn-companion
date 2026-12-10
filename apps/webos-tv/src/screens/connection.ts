export type DisplayState = 'disconnected' | 'connecting' | 'connected' | 'disconnecting' | 'degraded' | 'error';
export interface Status { state: DisplayState; region: string; health: string; confirmed: boolean; confirmationAgeSeconds: number | null; recovery?: string }
export type SendControl = (action: 'connect' | 'disconnect', key: string) => Promise<void>;

/** No status is displayed as connected unless current confirmation is explicit and fresh. */
export function safeDisplayState(status: Status): DisplayState {
  if (status.state === 'disconnected' && !status.confirmed) return 'error';
  if (status.state !== 'connected') return status.state;
  return status.confirmed && status.health === 'healthy' && status.confirmationAgeSeconds !== null && status.confirmationAgeSeconds >= 0 && status.confirmationAgeSeconds < 30 && status.region === 'South India' ? 'connected' : 'error';
}
export function mountConnection(root: HTMLElement, send: SendControl): { show(status: Status): void; destroy(): void } {
  const heading = document.createElement('h1'); heading.textContent = 'VPN companion';
  const state = document.createElement('p'); state.setAttribute('role', 'status'); state.textContent = 'Status unavailable';
  const detail = document.createElement('p');
  const connect = document.createElement('button'); connect.type = 'button'; connect.textContent = 'Connect';
  const disconnect = document.createElement('button'); disconnect.type = 'button'; disconnect.textContent = 'Disconnect';
  const controls = [connect, disconnect];
  let expiry: ReturnType<typeof setTimeout> | undefined;
  let alive = true;
  let nextAction = 0;
  function bind(button: HTMLButtonElement, action: 'connect' | 'disconnect') {
    button.addEventListener('click', () => {
      const attempt = ++nextAction;
      if (expiry !== undefined) clearTimeout(expiry);
      state.textContent = action === 'connect' ? 'connecting' : 'disconnecting';
      detail.textContent = '';
      const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
      const key = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
      void send(action, key).catch(() => { if (alive && attempt === nextAction) { state.textContent = 'error'; detail.textContent = 'Check the gateway and try again.'; } });
    });
  }
  bind(connect, 'connect'); bind(disconnect, 'disconnect');
  root.replaceChildren(heading, state, detail, connect, disconnect);
  return {
    show(status) {
      if (expiry !== undefined) clearTimeout(expiry);
      state.textContent = safeDisplayState(status);
      detail.textContent = `${status.region} · ${status.health}${status.recovery ? ` · ${status.recovery}` : ''}`;
      if (state.textContent === 'connected' && status.confirmationAgeSeconds !== null) {
        expiry = setTimeout(() => { state.textContent = 'error'; detail.textContent = 'Confirmation expired. Check the gateway.'; }, Math.max(0, (30 - status.confirmationAgeSeconds) * 1000));
      }
    },
    destroy() { alive = false; if (expiry !== undefined) clearTimeout(expiry); root.replaceChildren(); },
  };
}
