import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Info, LoaderCircle, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { detectHardware } from '../lib/hardware.js';
import { clamp } from '../lib/format.js';
import { LOCATIONS, guessLocationFromTimezone } from '../../../shared/locations.mjs';

export function JoinModal({ open, demo, onClose, onJoined }) {
  const [status, setStatus] = useState('scanning');
  const [hw, setHw] = useState(null);
  const [name, setName] = useState('My rig');
  const [vram, setVram] = useState('0');
  const [ram, setRam] = useState('8');
  const [locationId, setLocationId] = useState('bengaluru');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const nameRef = useRef(null);

  const scan = useCallback(async () => {
    setStatus('scanning');
    setError('');
    try {
      const result = await detectHardware();
      setHw(result);
      setVram(String(result.vramGb));
      setRam(String(result.ramGb));
      const osShort = result.os.split(' · ')[0];
      setName(`My ${osShort} rig`);
      const guess = guessLocationFromTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone);
      setLocationId(LOCATIONS.some((l) => l.id === guess.id) ? guess.id : 'bengaluru');
      setStatus('ready');
    } catch {
      setStatus('error');
      setError('Could not read this browser’s hardware. You can still run the node agent from a terminal.');
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setHw(null);
    setBusy(false);
    setError('');
    scan();
  }, [open, scan]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => { if (event.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, busy, onClose]);

  useEffect(() => {
    if (open && status === 'ready') {
      const timer = setTimeout(() => nameRef.current?.focus(), 60);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [open, status]);

  if (!open) return null;

  const submit = async (event) => {
    event.preventDefault();
    if (!hw || busy) return;
    const vramNum = Math.round(clamp(Number(vram) || 0, 0, 2048) * 10) / 10;
    const ramNum = Math.round(clamp(Number(ram) || 0, 0.5, 8192) * 10) / 10;
    const loc = LOCATIONS.find((l) => l.id === locationId) || LOCATIONS[0];
    const hardware = {
      gpuName: vramNum > 0 && !hw.hasGpu ? 'GPU (entered by member)' : hw.gpuName,
      gpuCount: vramNum > 0 ? Math.max(1, hw.gpuCount || 1) : 0,
      vramGb: vramNum,
      cpuCores: hw.cpuCores,
      cpuName: '',
      ramGb: ramNum,
      os: hw.os,
    };
    setBusy(true);
    setError('');
    try {
      const data = await api.join({
        name: name.trim() || 'My rig',
        hardware,
        location: { city: loc.city, country: loc.country, lat: loc.lat, lon: loc.lon },
      });
      onJoined({ id: data.node.id, token: data.token, name: data.node.name, kind: 'browser' });
    } catch (submitError) {
      setError(submitError.message || 'Could not join the pool. Try again.');
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="join-title">
        <div className="modal-head">
          <div>
            <div className="eyebrow">JOIN THE POOL</div>
            <h2 id="join-title">Share my machine</h2>
            <p>RigShare reads what your browser can see. Your machine joins the real network, not the demo data.</p>
          </div>
          <button type="button" className="modal-close" onClick={onClose} disabled={busy} aria-label="Close"><X size={17} /></button>
        </div>

        <form className="modal-body" onSubmit={submit}>
          {status === 'scanning' && (
            <div className="detect-status"><span className="spinner" aria-hidden="true" /> Reading WebGPU, CPU cores and memory…</div>
          )}
          {status === 'error' && <div className="form-error">{error}</div>}

          {status === 'ready' && hw && (
            <>
              <div className="scan-grid">
                <div className="scan-item wide">
                  <div className="k"><span>GPU</span><span className="detect-tag">{hw.apiUsed === 'None' ? 'NO ADAPTER' : hw.apiUsed.toUpperCase()}</span></div>
                  <div className="v">{hw.gpuName}</div>
                  <div className="n">
                    {hw.webgpu ? 'WebGPU adapter read' : hw.webgl ? 'WebGL renderer read' : 'Neither WebGPU nor WebGL gave a hardware adapter'}
                    {hw.gpuCount > 0 ? ` · counted as ${hw.gpuCount} GPU` : ' · CPU + RAM only'}
                  </div>
                </div>

                <div className="scan-item">
                  <div className="k"><span>VRAM</span><span className="detect-tag">{hw.vramKnown ? 'ESTIMATED' : 'CHECK THIS'}</span></div>
                  <div className="v inline-value">
                    <input className="inline-input" type="number" min="0" max="2048" step="0.5" value={vram} onChange={(event) => setVram(event.target.value)} aria-label="VRAM in GB" disabled={busy} />
                    <span>GB</span>
                  </div>
                  <div className="n">{hw.vramNote}</div>
                </div>

                <div className="scan-item">
                  <div className="k"><span>CPU CORES</span><span className="detect-tag">DETECTED</span></div>
                  <div className="v">{hw.cpuCores} logical cores</div>
                  <div className="n">From navigator.hardwareConcurrency. Your CPU model stays private.</div>
                </div>

                <div className="scan-item">
                  <div className="k"><span>RAM</span><span className="detect-tag">BROWSER ESTIMATE</span></div>
                  <div className="v inline-value">
                    <input className="inline-input" type="number" min="0.5" max="8192" step="0.5" value={ram} onChange={(event) => setRam(event.target.value)} aria-label="RAM in GB" disabled={busy} />
                    <span>GB</span>
                  </div>
                  <div className="n">{hw.ramNote}</div>
                </div>

                <div className="scan-item">
                  <div className="k"><span>SYSTEM</span><span className="detect-tag">DETECTED</span></div>
                  <div className="v">{hw.os}</div>
                  <div className="n">From the browser platform and user agent.</div>
                </div>
              </div>

              <div className="modal-form-grid">
                <div className="field">
                  <label htmlFor="join-name">Machine name</label>
                  <input ref={nameRef} id="join-name" className="input" type="text" maxLength={40} value={name} onChange={(event) => setName(event.target.value)} placeholder="My rig" disabled={busy} required />
                </div>
                <div className="field">
                  <label htmlFor="join-location">Location on the map</label>
                  <select id="join-location" className="select" value={locationId} onChange={(event) => setLocationId(event.target.value)} disabled={busy}>
                    {LOCATIONS.map((loc) => <option key={loc.id} value={loc.id}>{loc.city}, {loc.country}</option>)}
                  </select>
                </div>
              </div>

              <div className="modal-note">
                <Info size={15} aria-hidden="true" />
                <span>
                  Your node is online while this tab is open. Close the tab to stop sharing. For an always-on machine, use the agent command in “Your share”.
                  {demo ? ' Demo data is on: your node is real and appears next to the sample nodes.' : ' You are viewing real nodes only.'}
                </span>
              </div>

              {error && <div className="form-error">{error}</div>}

              <div className="modal-actions">
                <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={busy || name.trim().length < 2}>
                  {busy ? <LoaderCircle size={16} className="spin" aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
                  {busy ? 'Joining…' : 'Join the pool'}
                </button>
              </div>
            </>
          )}
        </form>
      </section>
    </div>
  );
}
