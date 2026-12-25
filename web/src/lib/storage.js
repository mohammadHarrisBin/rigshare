const CREDS_KEY = 'rigshare.myNodes.v1';
const DEMO_KEY = 'rigshare.demo.v1';

export function loadCreds() {
  try {
    const parsed = JSON.parse(localStorage.getItem(CREDS_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((c) => c && typeof c.id === 'string' && typeof c.token === 'string');
  } catch {
    return [];
  }
}

export function saveCreds(list) {
  try { localStorage.setItem(CREDS_KEY, JSON.stringify(list)); } catch { /* private mode */ }
}

export function loadDemoPref() {
  try { return localStorage.getItem(DEMO_KEY) !== '0'; } catch { return true; }
}

export function saveDemoPref(demo) {
  try { localStorage.setItem(DEMO_KEY, demo ? '1' : '0'); } catch { /* private mode */ }
}
