import { ShieldCheck } from 'lucide-react';
import { fmtCredits } from '../lib/format.js';

function shortGpu(node) {
  if (node.gpuCount <= 0) return 'CPU + RAM only';
  const name = node.gpuName
    .replace(/NVIDIA\s+GeForce\s+/i, '')
    .replace(/NVIDIA\s+/i, '')
    .replace(/AMD\s+Radeon\s+/i, '')
    .replace(/Intel\s+Arc\s+/i, 'Arc ');
  return `${node.gpuCount > 1 ? `${node.gpuCount}× ` : ''}${name}`;
}

export function TopRigs({ nodes }) {
  const ranked = [...nodes]
    .sort((a, b) => Number(b.online) - Number(a.online) || b.trustScore - a.trustScore || b.balanceCredits - a.balanceCredits || a.name.localeCompare(b.name))
    .slice(0, 5);

  return (
    <section className="card top-card">
      <div className="card-head">
        <div>
          <h2 className="card-title">Top rigs</h2>
          <p className="card-sub">Ranked by trust score: uptime, jobs done and rating.</p>
        </div>
      </div>
      <div className="card-body top-body">
        {ranked.length === 0 && (
          <div className="empty">
            <strong>No rigs yet</strong>
            <span>Be the first to share a machine.</span>
          </div>
        )}
        {ranked.map((node, index) => (
          <div className="rig-row" key={node.id}>
            <span className="rig-rank">{String(index + 1).padStart(2, '0')}</span>
            <span className={`status-dot ${node.online ? 'online' : 'offline'}`} aria-hidden="true" />
            <div className="rig-main">
              <div className="rig-name">
                {node.name}
                {node.isDemo && <span className="tag demo tiny">Demo</span>}
              </div>
              <div className="rig-meta">{node.city}{node.country ? `, ${node.country}` : ''} · {shortGpu(node)} · {node.vramGb > 0 ? `${node.vramGb} GB` : `${node.ramGb} GB RAM`}</div>
            </div>
            <div className="rig-right">
              <span className="trust-badge" title="Trust score"><ShieldCheck size={11} aria-hidden="true" /> {node.trustScore}</span>
              <div className="rig-earn">{fmtCredits(node.balanceCredits)}</div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
