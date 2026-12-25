import { ArrowRight } from 'lucide-react';
import { fmtInt, fmtUsd } from '../lib/format.js';

export function PoolCard({ settings, mining, onOpenEarnings, onOpenMining }) {
  return (
    <section className="card pool-card">
      <div className="card-head">
        <div>
          <h2 className="card-title">Pool split</h2>
          <p className="card-sub">How each finished job pays.</p>
        </div>
      </div>
      <div className="card-body">
        <div className="split-bar" aria-hidden="true">
          <span className="owner" />
          <span className="network" />
        </div>
        <div className="split-legend">
          <div><strong>{settings.ownerSharePct}%</strong><span>Node owner</span></div>
          <div className="right"><strong>{settings.networkSharePct}%</strong><span>Network</span></div>
        </div>
        <div className="rate-line">
          <div>
            <div className="k">GPU-hour rate</div>
            <div className="rate-value">{fmtInt(settings.pricePerGpuHour)} <small>cr / GPU-h</small></div>
          </div>
          <div className="rate-usd">≈ {fmtUsd(settings.pricePerGpuHour)} per GPU-hour</div>
        </div>
        <p className="pool-note">Demo credits only. 100 cr ≈ $1.00 estimated. Real payouts need real paying customers; no cash-out exists yet.</p>
        <div className="pool-mining">
          <div className="k">Background mining · opt-in</div>
          <div className="pool-mining-line">
            <strong>{mining.activeNodes}</strong><span>mining now</span>
            <strong>{mining.pausedNodes}</strong><span>paused for buyers</span>
            <strong>{mining.spareCpuCores}</strong><span>spare cores</span>
          </div>
          <p className="pool-note">Buyers come first: mining pauses while a job runs on a node. Mining credits are estimates and use the same {settings.ownerSharePct}/{settings.networkSharePct} split.</p>
          <button type="button" className="text-link pool-link" onClick={onOpenMining}>
            Mining settings <ArrowRight size={13} />
          </button>
        </div>
        <button type="button" className="text-link pool-link" onClick={onOpenEarnings}>
          Earnings &amp; payout history <ArrowRight size={13} />
        </button>
      </div>
    </section>
  );
}
