import { useEffect, useRef } from 'react';
import { simulatedResultHash } from '../../../shared/sim-hash.mjs';

// Keeps every browser node owned by this tab online and runs the simulated
// workload (wait, then SHA-256) for jobs the server assigns to it.
export function useBrowserWorker(creds, onDetectAgent, onChanged) {
  const processing = useRef(new Set());
  const agentManaged = useRef(new Set());
  const onDetectRef = useRef(onDetectAgent);
  const onChangedRef = useRef(onChanged);
  onDetectRef.current = onDetectAgent;
  onChangedRef.current = onChanged;

  const browserKey = creds
    .filter((c) => c.kind === 'browser')
    .map((c) => `${c.id}:${c.token}`)
    .join('|');

  useEffect(() => {
    const browserCreds = creds.filter((c) => c.kind === 'browser' && !agentManaged.current.has(c.id));
    if (!browserCreds.length) return undefined;

    let stopped = false;
    let timer = null;
    const timers = new Set();

    const runJob = (cred, job) => {
      const wait = Math.max(0, Number(job.startedAt) + Number(job.runMs) - Date.now());
      const handle = setTimeout(async () => {
        timers.delete(handle);
        try {
          if (stopped) return;
          const resultHash = simulatedResultHash(job.id, cred.id);
          const response = await fetch(`/api/nodes/${encodeURIComponent(cred.id)}/jobs/${encodeURIComponent(job.id)}/result`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cred.token}` },
            body: JSON.stringify({ resultHash }),
          });
          if (response.ok) onChangedRef.current?.();
        } catch { /* the server will mark the job failed if this tab is gone */ }
        finally {
          setTimeout(() => processing.current.delete(job.id), 4000);
        }
      }, wait + 40);
      timers.add(handle);
    };

    const tick = async () => {
      for (const cred of browserCreds) {
        if (stopped || agentManaged.current.has(cred.id)) continue;
        try {
          const response = await fetch(`/api/nodes/${encodeURIComponent(cred.id)}/poll`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${cred.token}` },
          });
          if (response.status === 409) {
            agentManaged.current.add(cred.id);
            onDetectRef.current?.(cred.id, 'agent');
            continue;
          }
          if (response.status === 404) {
            agentManaged.current.add(cred.id);
            onDetectRef.current?.(cred.id, 'missing');
            continue;
          }
          if (!response.ok) continue;
          const data = await response.json();
          const job = data.job;
          if (!job || processing.current.has(job.id)) continue;
          processing.current.add(job.id);
          runJob(cred, job);
        } catch { /* retry on next poll */ }
      }
    };

    tick();
    timer = setInterval(tick, 1500);
    return () => {
      stopped = true;
      clearInterval(timer);
      for (const handle of timers) clearTimeout(handle);
      timers.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [browserKey]);
}
