const TOKEN_KEY = 'cvp_inventory_jwt';

export const authStore = {
  get token() {
    return localStorage.getItem(TOKEN_KEY) || '';
  },
  set token(value) {
    if (value) localStorage.setItem(TOKEN_KEY, value);
    else localStorage.removeItem(TOKEN_KEY);
  },
  clear() {
    localStorage.removeItem(TOKEN_KEY);
  },
};

const parseError = (payload, status) => {
  const message =
    payload?.error?.message ||
    payload?.message ||
    payload?.error ||
    (status === 401 ? 'A sessão terminou. Inicie sessão novamente.' : 'Ocorreu um erro no pedido.');
  const error = new Error(message);
  error.status = status;
  error.payload = payload;
  return error;
};

export async function api(path, options = {}) {
  const headers = new Headers(options.headers || {});
  if (authStore.token) headers.set('Authorization', `Bearer ${authStore.token}`);
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');

  const response = await fetch(path, { ...options, headers });
  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json') ? await response.json() : await response.text();

  if (!response.ok) throw parseError(payload, response.status);
  return payload;
}

export async function downloadFile(path, fallbackName) {
  const headers = new Headers();
  if (authStore.token) headers.set('Authorization', `Bearer ${authStore.token}`);
  const response = await fetch(path, { headers });
  if (!response.ok) {
    let payload = null;
    try { payload = await response.json(); } catch { payload = null; }
    throw parseError(payload, response.status);
  }

  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const filename = match?.[1] || fallbackName;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
