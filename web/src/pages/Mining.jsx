import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, Cpu, LoaderCircle, Pickaxe, Share2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { cn, fmtInt, fmtUsd } from '../lib/format.js';

const STATE_LABEL = {
  mining: { label: 'MINING', cls: 'mining' },
  paused: { label: 'PAUSED · BUYER JOB', cls: 'paused' },
  off: { label: 'OFF', cls: 'off' },
  offline: { label: 'OFFLINE', cls: 'offline' },
  'no-spare': { label: 'NO SPARE CORES', cls: 'off' },
};

function MiningControl({ node, cred, refresh, showToast }) {
  const [enabled, setEnabled] = useState(node.mining.enabled);
  const [cpu, setCpu] = useState(String(node.mining.reserveCpuCores));
  const [vram, setVram] = useState(String(node.mining.reserveVramGb));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setEnabled(node.mining.enabled);
    setCpu(String(node.mining.reserveCpuCores));
    setVram(String(node.mining.reserveVramGb));
    setError('');
  }, [node.id, node.mining.enabled, node.mining.reserveCpuCores, node.mining.reserveVramGb]);

  const cpuNum = Number(cpu);
  const vramNum = Number(vram);
  const spare = enabled && Number.isFinite(cpuNum) ? Math.max(0, node.cpuCores - Math.round(cpuNum)) : 0;

  const save = async () => {
    if (enabled) {
      if (!Number.isInteger(cpuNum) || cpuNum < 1 || cpuNum > node.cpuCores - 1) {
        setError(`Reserve between 1 and ${Math.max(1, node.cpuCores - 1)} CPU core${node.cpuCores - 1 === 1 ? '' : 's'} for buyers. At least 1 core must stay spare for mining.`);
        return;
      }
    } else if (!Number.isInteger(cpuNum) || cpuNum < 1) {
      setError('Reserved CPU cores must be a whole number of at least 1.');
      return;
    }
    if (!Number.isFinite(vramNum) || vramNum < 0 || vramNum > node.vramGb) {
      setError(`Reserved VRAM must be between 0 and ${node.vramGb} GB.`);
      return;
    }
    if (!cred?.token) { setError('This node is not linked to a token. Link it in “Your share” first.'); return; }
    setBusy(true);
    setError('');
    try {
      await api.setMining(cred.id, cred.token, { enabled, reserveCpuCores: Math.round(cpuNum), reserveVramGb: vramNum });
      showToast(enabled ? `${node.name} opted in to background mining` : `${node.name} mining turned off`);
      await refresh();
    } catch (err) {
      setError(err.message || 'Could not save mining settings.');
    }
    setBusy(false);
  };

  return (
    <section className={cn('card', 'mining-control', enabled && 'is-on')}>
      <div className="card-head">
        <div>
          <h2 className="card-title">{node.name}</h2>
          <p className="card-sub">
            {node.cpuCores} CPU cores · {node.vramGb} GB VRAM · {node.kind === 'agent' ? 'Agent' : 'Browser tab'} · {fmtInt(node.mining.creditedCredits)} cr mining earned
          </p>
        </div>
        <span className={cn('mining-badge', STATE_LABEL[node.mining.state]?.cls || 'off')}>{STATE_LABEL[node.mining.state]?.label || 'OFF'}</span>
      </div>
      <div className="form-body">
        <div className="mining-toggle-row">
          <button
            type="button"
            className={cn('demo-toggle', enabled && 'is-on')}
            role="switch"
            aria-checked={enabled}
            aria-label={`Background mining for ${node.name}`}
            onClick={() => { setEnabled((value) => !value); setError(''); }}
            disabled={busy}
          >
            <span className="demo-toggle-text"><span className="demo-dot" aria-hidden="true" /><span>{enabled ? 'Mining on' : 'Mining off'}</span></span>
            <span className="switch" aria-hidden="true"><span className="switch-knob" /></span>
          </button>
          <span className="mining-spare">
            {enabled ? `${spare} spare core${spare === 1 ? '' : 's'} for mining · ${fmtInt(node.mining.creditsPerHour)} cr/h estimated` : 'Off. No cores are used for mining.'}
          </span>
        </div>

        <div className="field-row">
          <div className="field">
            <label htmlFor={`mine-cpu-${node.id}`}>CPU cores kept for buyers</label>
            <div className="input-suffix">
              <input
                id={`mine-cpu-${node.id}`} className="input" type="number" min="1" max={Math.max(1, node.cpuCores - 1)} step="1"
                value={cpu} onChange={(event) => { setCpu(event.target.value); setError(''); }} disabled={busy}
              />
              <span>cores</span>
            </div>
            <p className="mining-hint">Minimum 1. The rest are spare and can be used for mining.</p>
          </div>
          <div className="field">
            <label htmlFor={`mine-vram-${node.id}`}>VRAM kept for buyers</label>
            <div className="input-suffix">
              <input
                id={`mine-vram-${node.id}`} className="input" type="number" min="0" max={node.vramGb} step="1"
                value={vram} onChange={(event) => { setVram(event.target.value); setError(''); }} disabled={busy}
              />
              <span>GB</span>
            </div>
            <p className="mining-hint">Mining is CPU-only here. Buyer jobs can use the full node, and they always run first.</p>
          </div>
        </div>

        <p className="form-footnote">
          Mining starts only when this node is idle. It pauses as soon as a buyer job runs on the node and resumes when the job ends.
          Credits are estimates and split {node.mining ? '85% owner / 15% network' : '85/15'}.
        </p>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button type="button" className="btn btn-primary" onClick={save} disabled={busy || node.cpuCores < 2}>
          {busy ? <LoaderCircle size={15} className="spin" aria-hidden="true" /> : <Pickaxe size={15} aria-hidden="true" />}
          {busy ? 'Saving…' : 'Save mining settings'}
        </button>
        {node.cpuCores < 2 && <p className="mining-hint">This node has only 1 CPU core. It needs at least 2 cores so 1 can stay reserved for buyers.</p>}
      </div>
    </section>
  );
}

function MiningNodeCard({ node, mine }) {
  const meta = STATE_LABEL[mine.state] || STATE_LABEL.off;
  return (
    <article className={cn('mining-node', mine.state === 'mining' && 'is-mining', mine.state === 'paused' && 'is-paused')}>
      <div className="mining-node-top">
        <div>
          <div className="mining-node-name">
            {node.name}
            {node.isDemo && <span className="tag demo tiny">Demo</span>}
          </div>
          <div className="mining-node-sub">
            {node.city} · {node.cpuCores} cores · {node.vramGb} GB VRAM · {node.kind === 'agent' ? 'Agent' : node.kind === 'demo' ? 'Demo node' : 'Browser tab'}
          </div>
        </div>
        <span className={cn('mining-badge', meta.cls)}>{meta.label}</span>
      </div>
      <div className="mining-metrics">
        <div className="mining-metric"><div className="k">Spare cores</div><div className="v">{mine.enabled ? mine.spareCpuCores : '—'}</div></div>
        <div className="mining-metric"><div className="k">Est. credits / h</div><div className="v">{mine.enabled ? fmtInt(mine.creditsPerHour) : '—'}</div></div>
        <div className="mining-metric"><div className="k">Mining earned</div><div className="v">{fmtInt(mine.creditedCredits)} <small>cr</small></div></div>
      </div>
      <div className="mining-node-foot">
        <span>{mine.enabled ? `Kept for buyers: ${mine.reserveCpuCores} cores · ${mine.reserveVramGb} GB` : 'Mining off (opt-in only)'}</span>
        <span>{mine.enabled ? `Pending ${mine.pendingCredits.toFixed(2)} cr` : ''}</span>
      </div>
    </article>
  );
}

export function Mining({ state, now, myNodes, creds, onJoin, refresh, showToast }) {
  const { mining, nodes, earnings, settings } = state;
  const credById = new Map(creds.map((cred) => [cred.id, cred]));
  const sortedNodes = [...nodes].sort((a, b) => {
    const order = { mining: 0, paused: 1, offline: 2, 'no-spare': 3, off: 4 };
    return (order[a.mining.state] ?? 5) - (order[b.mining.state] ?? 5)
      || Number(b.mining.enabled) - Number(a.mining.enabled)
      || b.mining.creditedCredits - a.mining.creditedCredits
      || a.name.localeCompare(b.name);
  });

  return (
    <>
      <section className="page-head">
        <div className="page-head-copy">
          <div className="eyebrow">
            <span className="live-dot" aria-hidden="true" /> BACKGROUND MINING
            <span className="eyebrow-mode">· OPT-IN</span>
          </div>
          <h1>Spare cores can work <span className="hl">when buyers are away.</span></h1>
          <p>Opt a node in to background mining. Buyer jobs come first: mining uses only the CPU cores you do not reserve, and it pauses while a buyer job runs on that node. Mining credits are estimates and split {settings.ownerSharePct}% to the node owner and {settings.networkSharePct}% to the network.</p>
        </div>
      </section>

      <div className="warn-card" role="note">
        <AlertTriangle size={18} aria-hidden="true" />
        <div>
          <strong>Estimates, not Monero payouts.</strong> Mining credits here are demo credits (100 cr ≈ $1.00 estimated) for the ledger. The RigShare agent can run <code>xmrig</code> with your own wallet and pool; the pool pays your wallet directly. RigShare never holds Monero and cannot promise mining income.
        </div>
      </div>

      <div className="earn-summary">
        <div className="earn-card total">
          <div className="k"><Pickaxe size={13} aria-hidden="true" /> Mining credits · estimated</div>
          <div className="v">{fmtInt(earnings.miningCredits)} <small>cr</small></div>
          <div className="usd">≈ {fmtUsd(earnings.miningCredits)} estimated · about {fmtInt(mining.estimatedCreditsPerHour)} cr/h now</div>
        </div>
        <div className="earn-card owner">
          <div className="k"><Cpu size={13} aria-hidden="true" /> Node owners · {settings.ownerSharePct}%</div>
          <div className="v">{fmtInt(earnings.miningOwnerCredits)} <small>cr</small></div>
          <div className="usd">≈ {fmtUsd(earnings.miningOwnerCredits)} estimated · owner share</div>
        </div>
        <div className="earn-card network">
          <div className="k"><Share2 size={13} aria-hidden="true" /> Network · {settings.networkSharePct}%</div>
          <div className="v">{fmtInt(earnings.miningNetworkCredits)} <small>cr</small></div>
          <div className="usd">≈ {fmtUsd(earnings.miningNetworkCredits)} estimated · network share</div>
        </div>
      </div>

      <div className="mining-strip">
        <div><span className="k">Mining now</span><strong>{fmtInt(mining.activeNodes)}</strong><small>nodes active</small></div>
        <div><span className="k">Paused for buyers</span><strong>{fmtInt(mining.pausedNodes)}</strong><small>buyer job running</small></div>
        <div><span className="k">Spare cores</span><strong>{fmtInt(mining.spareCpuCores)}</strong><small>offered to mining</small></div>
        <div><span className="k">Cores kept for buyers</span><strong>{fmtInt(mining.reserveCpuCores)}</strong><small>reserved</small></div>
        <div><span className="k">VRAM kept for buyers</span><strong>{fmtInt(mining.reserveVramGb)} <em>GB</em></strong><small>reserved</small></div>
      </div>

      <div className="section-head">
        <div>
          <h2>Your mining settings</h2>
          <p>Opt-in is per node. Set the CPU cores and VRAM to keep for buyers; mining only gets the spare CPU cores.</p>
        </div>
        <span className="tag sim">OPT-IN</span>
      </div>

      {myNodes.length === 0 ? (
        <section className="card">
          <div className="empty">
            <strong>No machines in “Your share” yet</strong>
            <span>Share a machine from the browser or link an agent token. Then set its reserve and opt in to mining here. Demo nodes show how it works, but only you can change your nodes.</span>
            <button type="button" className="btn btn-primary btn-sm" onClick={onJoin}><Share2 size={14} aria-hidden="true" /> Share my machine</button>
          </div>
        </section>
      ) : (
        <div className="mining-controls">
          {myNodes.map((node) => <MiningControl key={node.id} node={node} cred={credById.get(node.id)} refresh={refresh} showToast={showToast} />)}
        </div>
      )}

      <div className="section-head">
        <div>
          <h2>All nodes</h2>
          <p>Mining state, reserves and estimated credits for every node in this view. {state.demo ? 'Demo nodes are included.' : 'Real nodes only.'}</p>
        </div>
        <span className="tag">{sortedNodes.filter((n) => n.mining.enabled).length} opted in</span>
      </div>

      {sortedNodes.length === 0 ? (
        <section className="card"><div className="empty"><strong>No nodes yet</strong><span>Share a machine to see mining state here.</span></div></section>
      ) : (
        <div className="mining-grid">
          {sortedNodes.map((node) => <MiningNodeCard key={node.id} node={node} mine={node.mining} />)}
        </div>
      )}

      <div className="mining-info-grid">
        <section className="card">
          <div className="card-head"><div><h2 className="card-title">How buyer priority works</h2><p className="card-sub">The order is simple: buyers first, mining second.</p></div></div>
          <div className="card-body">
            <div className="mining-steps">
              <div className="mining-step"><b>01</b><strong>You opt in</strong><span>Choose the cores and VRAM kept for buyers. Only spare CPU cores are offered to mining.</span></div>
              <div className="mining-step"><b>02</b><strong>Buyers post jobs</strong><span>Jobs still match the full node by VRAM. Reserves never block a buyer job.</span></div>
              <div className="mining-step"><b>03</b><strong>Mining pauses</strong><span>When a buyer job runs on the node, mining stops until the job finishes.</span></div>
              <div className="mining-step"><b>04</b><strong>The ledger pays out</strong><span>Estimated mining credits settle in blocks of {settings.miningFlushCredits} cr at {settings.ownerSharePct}/{settings.networkSharePct}, with the larger share for the node owner.</span></div>
            </div>
            <p className="pool-note mining-note">Rates shown use {settings.miningRatePerCoreHour} demo credits per spare core-hour. Real Monero earnings depend on your hardware, pool and network difficulty. No XMR is paid by RigShare.</p>
          </div>
        </section>

        <section className="card">
          <div className="card-head"><div><h2 className="card-title">Run xmrig with the agent</h2><p className="card-sub">Optional. Needs the xmrig binary, your Monero address and a pool.</p></div></div>
          <div className="card-body">
            <pre className="mining-cmd">{`node agent/index.mjs \\
  --token <your-token> --server <server-url> \\
  --mine --wallet <monero-address> \\
  --pool pool.supportxmr.com:3333 \\
  --reserve-cores 2 --reserve-vram-gb 8`}</pre>
            <p className="pool-note">With <code>--mine</code>, the agent sends your reserve to RigShare, starts xmrig on the spare cores when the node is idle, and stops xmrig before a buyer job runs. xmrig pays your own wallet through the pool. Use <code>--xmrig /path/to/xmrig</code> if the binary is not on PATH. Test with <code>--dry-run</code> first: it never starts xmrig.</p>
          </div>
        </section>
      </div>
    </>
  );
}
