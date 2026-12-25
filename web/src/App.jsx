import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TopBar } from './components/TopBar.jsx';
import { MobileNav } from './components/MobileNav.jsx';
import { Toast } from './components/Toast.jsx';
import { JoinModal } from './components/JoinModal.jsx';
import { Dashboard } from './pages/Dashboard.jsx';
import { Jobs } from './pages/Jobs.jsx';
import { Earnings } from './pages/Earnings.jsx';
import { Mining } from './pages/Mining.jsx';
import { api } from './lib/api.js';
import { GITHUB_URL } from './lib/constants.js';
import { loadCreds, loadDemoPref, saveCreds, saveDemoPref } from './lib/storage.js';
import { useBrowserWorker } from './hooks/useBrowserWorker.js';
import { GitHubMark } from './components/GitHubMark.jsx';

const ROUTES = ['dashboard', 'jobs', 'earnings', 'mining'];

function routeFromHash() {
  const value = window.location.hash.replace(/^#\/?/, '');
  return ROUTES.includes(value) ? value : 'dashboard';
}

export default function App() {
  const [route, setRoute] = useState(routeFromHash);
  const [demo, setDemo] = useState(loadDemoPref);
  const [state, setState] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [wsLive, setWsLive] = useState(false);
  const [creds, setCreds] = useState(loadCreds);
  const [joinOpen, setJoinOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [highlightJob, setHighlightJob] = useState(null);
  const [now, setNow] = useState(() => Date.now());

  const offsetRef = useRef(0);
  const requestIdRef = useRef(0);
  const refreshTimerRef = useRef(null);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((message, tone = 'ok') => {
    setToast({ message, tone, key: Date.now() });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3600);
  }, []);

  const refresh = useCallback(async ({ silent = false } = {}) => {
    const id = ++requestIdRef.current;
    try {
      const data = await api.getState(demo);
      if (id !== requestIdRef.current) return;
      offsetRef.current = data.serverTime - Date.now();
      setState(data);
      setLoadError('');
    } catch (error) {
      if (id === requestIdRef.current && !silent) setLoadError(error.message || 'Could not reach the RigShare server.');
    }
  }, [demo]);

  // Reload when the demo toggle changes. Drop stale state so the new scope never flashes.
  useEffect(() => {
    setState((previous) => (previous && previous.demo === demo ? previous : null));
    refresh();
  }, [demo, refresh]);

  // Polling backup for WebSocket updates.
  useEffect(() => {
    const id = setInterval(() => refresh({ silent: true }), 4000);
    return () => clearInterval(id);
  }, [refresh]);

  // A shared clock for "time ago", job progress and live counters.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() + offsetRef.current), 1000);
    return () => clearInterval(id);
  }, []);

  // Live updates over WebSocket. The server only says "something changed".
  useEffect(() => {
    let closed = false;
    let retry = null;
    let socket = null;
    const connect = () => {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      try { socket = new WebSocket(`${proto}//${window.location.host}/live`); } catch { retry = setTimeout(connect, 2000); return; }
      socket.onopen = () => setWsLive(true);
      socket.onmessage = (event) => {
        let message;
        try { message = JSON.parse(event.data); } catch { return; }
        if (message.type === 'invalidate') {
          if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
          refreshTimerRef.current = setTimeout(() => refresh({ silent: true }), 90);
        }
      };
      socket.onclose = () => {
        setWsLive(false);
        socket = null;
        if (!closed) retry = setTimeout(connect, 2000);
      };
      socket.onerror = () => { try { socket?.close(); } catch { /* ignore */ } };
    };
    connect();
    return () => {
      closed = true;
      clearTimeout(retry);
      clearTimeout(refreshTimerRef.current);
      try { socket?.close(); } catch { /* ignore */ }
    };
  }, [refresh]);

  useEffect(() => {
    const onHash = () => {
      setRoute(routeFromHash());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = useCallback((next) => {
    if (next === route) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    window.location.hash = `#/${next}`;
  }, [route]);

  const toggleDemo = useCallback(() => {
    setDemo((previous) => {
      const next = !previous;
      saveDemoPref(next);
      showToast(next ? 'Demo data on · sample nodes, jobs and credits' : 'Real network only · demo data hidden', 'info');
      return next;
    });
  }, [showToast]);

  const setCredsAndSave = useCallback((updater) => {
    setCreds((previous) => {
      const next = typeof updater === 'function' ? updater(previous) : updater;
      saveCreds(next);
      return next;
    });
  }, []);

  const handleJoined = useCallback((cred) => {
    setCredsAndSave((previous) => [...previous.filter((c) => c.id !== cred.id), cred]);
    setJoinOpen(false);
    setHighlightJob(null);
    showToast(`${cred.name} joined the pool`);
    refresh({ silent: true });
  }, [refresh, setCredsAndSave, showToast]);

  const handleCredStatus = useCallback((id, status) => {
    if (status === 'agent') {
      setCredsAndSave((previous) => previous.map((c) => (c.id === id ? { ...c, kind: 'agent' } : c)));
      showToast('This node now runs through the agent', 'info');
      refresh({ silent: true });
    } else if (status === 'missing') {
      setCredsAndSave((previous) => previous.filter((c) => c.id !== id));
      showToast('A saved machine was not found on this server', 'info');
      refresh({ silent: true });
    }
  }, [refresh, setCredsAndSave, showToast]);

  const linkAgent = useCallback(async (token) => {
    const data = await api.linkNode(token);
    const cred = { id: data.node.id, token: data.token, name: data.node.name, kind: data.node.kind };
    setCredsAndSave((previous) => [...previous.filter((c) => c.id !== cred.id), cred]);
    showToast(`Linked ${data.node.name} to Your share`);
    refresh({ silent: true });
    return data.node;
  }, [refresh, setCredsAndSave, showToast]);

  useBrowserWorker(creds, handleCredStatus, useCallback(() => refresh({ silent: true }), [refresh]));

  const copyText = useCallback(async (text, message = 'Copied') => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const area = document.createElement('textarea');
        area.value = text;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        area.remove();
      }
      showToast(message);
    } catch {
      showToast('Could not copy. Select the text and copy it by hand.', 'error');
    }
  }, [showToast]);

  const resetDemo = useCallback(async () => {
    try {
      await api.resetDemo();
      setHighlightJob(null);
      showToast('Demo data reset');
      refresh({ silent: true });
    } catch (error) {
      showToast(error.message || 'Could not reset demo data', 'error');
    }
  }, [refresh, showToast]);

  const handleJobCreated = useCallback((job) => {
    setHighlightJob(job.id);
    refresh({ silent: true });
    showToast(job.status === 'running' ? 'Job matched · running now' : 'Job queued · matching a node now', 'info');
  }, [refresh, showToast]);

  const myNodeIds = useMemo(() => new Set(creds.map((c) => c.id)), [creds]);
  const myNodes = useMemo(() => (state?.nodes || []).filter((n) => myNodeIds.has(n.id)), [state, myNodeIds]);

  const activeJobs = state ? state.totals.jobsRunning + state.totals.jobsQueued : 0;
  const pageProps = {
    state, demo, now, refresh: () => refresh({ silent: true }), showToast, copyText,
    navigate, myNodes, creds, onJoin: () => setJoinOpen(true), linkAgent, resetDemo, highlightJob,
  };

  return (
    <div className="app-shell">
      <TopBar route={route} navigate={navigate} demo={demo} onToggleDemo={toggleDemo} activeJobs={activeJobs} />
      <main className="container main">
        {state ? (
          <>
            {route === 'dashboard' && <Dashboard {...pageProps} wsLive={wsLive} />}
            {route === 'jobs' && <Jobs {...pageProps} onJobCreated={handleJobCreated} />}
            {route === 'earnings' && <Earnings {...pageProps} />}
            {route === 'mining' && <Mining {...pageProps} />}
          </>
        ) : (
          <div className="loading-card">
            {loadError ? (
              <>
                <strong>Cannot reach the pool</strong>
                <p>{loadError}</p>
                <button type="button" className="btn btn-primary" onClick={() => refresh()}>Try again</button>
              </>
            ) : (
              <>
                <span className="spinner" aria-hidden="true" />
                <strong>Loading the pool…</strong>
                <p>Reading nodes, jobs and balances.</p>
              </>
            )}
          </div>
        )}
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <p>RigShare shares compute — GPU, VRAM, CPU and RAM — not electricity. Demo credits are not real money.</p>
          <p className="footer-links">
            <a href={GITHUB_URL} target="_blank" rel="noreferrer"><GitHubMark size={14} /> GitHub</a>
            <span>·</span><span>MIT License</span>
          </p>
        </div>
      </footer>

      <MobileNav route={route} navigate={navigate} activeJobs={activeJobs} />
      <JoinModal open={joinOpen} demo={demo} onClose={() => setJoinOpen(false)} onJoined={handleJoined} />
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
