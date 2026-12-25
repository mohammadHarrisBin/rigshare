import { ArrowRight } from 'lucide-react';
import { fmtInt, fmtUsd } from '../lib/format.js';

export function PoolCard({ settings, onOpenEarnings }) {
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
        <button type="button" className="text-link pool-link" onClick={onOpenEarnings}>
          Earnings &amp; payout history <ArrowRight size={13} />
        </button>
      </div>
    </section>
  );
}
