import { useMemo, useState } from 'react';
import { ArrowUpRight, Copy, Laptop, LoaderCircle, Terminal } from 'lucide-react';
import { cn, fmtGb, fmtInt, fmtUsd } from '../lib/format.js';

function specLine(node) {
  const gpu = node.gpuCount > 0
    ? `${node.gpuName}${node.gpuCount > 1 ? ` × ${node.gpuCount}` : ''} · ${fmtGb(node.vramGb)} GB VRAM${node.freeVramGb < node.vramGb ? ` (${fmtGb(node.freeVramGb)} free)` : ''}`
    : (node.gpuName || 'No GPU');
  return `${gpu} · ${node.cpuCores} cores · ${fmtGb(node.ramGb)} GB RAM`;
}

export function YourShare({ myNodes, creds, onJoin, linkAgent, copyText }) {
  const [linkOpen, setLinkOpen] = useState(false);
  const [token, setToken] = useState('');
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkError, setLinkError] = useState('');

  const credById = useMemo(() => new Map(creds.map((c) => [c.id, c])), [creds]);
  const sum = useMemo(() => myNodes.reduce((acc, n) => ({
    vram: acc.vram + (n.gpuCount > 0 ? n.vramGb : 0),
    cores: acc.cores + n.cpuCores,
    balance: acc.balance + n.balanceCredits,
  }), { vram: 0, cores: 0, balance: 0 }), [myNodes]);

  const serverOrigin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:8787';

  const submitLink = async (event) => {
    event.preventDefault();
    const value = token.trim();
    if (value.length < 8) { setLinkError('Paste the full token (at least 8 characters).'); return; }
    setLinkBusy(true);
    setLinkError('');
    try {
      await linkAgent(value);
      setToken('');
      setLinkOpen(false);
    } catch (error) {
      setLinkError(error.message || 'Could not link that token.');
    }
    setLinkBusy(false);
  };

  return (
    <section className="card share-card">
      <div className="card-head">
        <div>
          <h2 className="card-title">Your share</h2>
          <p className="card-sub">Machines added from this browser.</p>
        </div>
        {myNodes.length > 0 && <span className="tag mine">YOURS</span>}
      </div>
      <div className="card-body">
        {myNodes.length === 0 ? (
          <div className="share-empty">
            <div className="share-empty-icon" aria-hidden="true"><Laptop size={22} strokeWidth={1.8} /></div>
            <h3>Your rig is not in the pool yet.</h3>
            <p>Share this machine from the browser, or run the agent on a machine that stays on. You decide when to stop sharing.</p>
            <div className="share-actions">
              <button type="button" className="btn btn-primary" onClick={onJoin}>
                Share my machine <ArrowUpRight size={15} />
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setLinkOpen(true)}>
                <Terminal size={15} /> Use the agent
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="share-summary">
              <div><div className="k">Machines</div><div className="v">{fmtInt(myNodes.length)}</div></div>
              <div><div className="k">VRAM shared</div><div className="v">{fmtGb(sum.vram)}<small>GB</small></div></div>
              <div><div className="k">Balance</div><div className="v">{fmtInt(sum.balance)}<small>cr</small></div></div>
              <div><div className="k">Est. USD</div><div className="v">${fmtUsd(sum.balance).slice(1)}</div></div>
            </div>

            {myNodes.map((node) => {
              const cred = credById.get(node.id);
              const command = cred && node.kind === 'browser'
                ? `node agent/index.mjs --token ${cred.token} --server ${serverOrigin}`
                : '';
              return (
                <div className="share-node" key={node.id}>
                  <div className="share-node-top">
                    <div className="share-node-info">
                      <div className="share-node-name">
                        {node.name}
                        <span className={cn('status-dot', node.online ? 'online' : 'offline')} aria-hidden="true" />
                        <span className="muted-status">{node.online ? 'Online' : 'Offline'}</span>
                        <span className="tag">{node.kind === 'agent' ? 'Agent' : 'Browser tab'}</span>
                      </div>
                      <div className="share-node-specs">{specLine(node)}</div>
                    </div>
                    <div className="share-node-money">
                      <strong>{fmtInt(node.balanceCredits)} cr</strong>
                      <span>≈ {fmtUsd(node.balanceCredits)} est. USD</span>
                    </div>
                  </div>
                  {command && (
                    <>
                      <div className="agent-cmd">
                        <code title={command}>{command}</code>
                        <button type="button" className="copy-btn" onClick={() => copyText(command, 'Agent command copied')} aria-label="Copy agent command">
                          <Copy size={13} />
                        </button>
                      </div>
                      <div className="agent-hint">
                        Optional: run this command on the machine to keep it online without the tab. Add <code>--dry-run</code> to report only.
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </>
        )}

        <div className="link-agent">
          <button
            type="button"
            className="text-link"
            onClick={() => { setLinkOpen((open) => !open); setLinkError(''); }}
            aria-expanded={linkOpen}
          >
            <Terminal size={13} aria-hidden="true" />
            {linkOpen ? 'Cancel' : (myNodes.length === 0 ? 'Have an agent token? Link it' : 'Link another agent')}
          </button>
          {linkOpen && (
            <>
              <form className="link-form" onSubmit={submitLink}>
                <input
                  className="input"
                  type="password"
                  autoComplete="off"
                  placeholder="rig_… agent token"
                  value={token}
                  onChange={(event) => setToken(event.target.value)}
                  aria-label="Agent token"
                  disabled={linkBusy}
                />
                <button className="btn btn-ghost btn-sm" type="submit" disabled={linkBusy}>
                  {linkBusy ? <LoaderCircle size={14} className="spin" aria-hidden="true" /> : null}
                  Link
                </button>
              </form>
              {linkError && <div className="form-error">{linkError}</div>}
              <div className="agent-hint">Use the token from your agent command, or any private token that agent is already running with.</div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
