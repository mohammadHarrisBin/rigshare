import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, Coins, Info, LoaderCircle, ShieldCheck, TrendingUp,
} from 'lucide-react';
import { api } from '../lib/api.js';
import {
  cn, creditsToUsd, fmtCredits, fmtDateTime, fmtInt, fmtUsd, timeAgo,
} from '../lib/format.js';

export function Earnings({ state, demo, now, myNodes, refresh, showToast }) {
  const { earnings, settings, totals, nodes } = state;
  const [rateInput, setRateInput] = useState(String(settings.pricePerGpuHour));
  const [saving, setSaving] = useState(false);
  const [rateError, setRateError] = useState('');
  const [visiblePayouts, setVisiblePayouts] = useState(10);

  // Keep the field in sync when the server rate changes (for example after save).
  useEffect(() => { setRateInput(String(settings.pricePerGpuHour)); }, [settings.pricePerGpuHour]);

  const rateNum = Number(rateInput);
  const rateValid = Number.isInteger(rateNum) && rateNum >= 1 && rateNum <= 100000;
  const rateChanged = rateValid && rateNum !== settings.pricePerGpuHour;
  const myNodeIds = useMemo(() => new Set(myNodes.map((n) => n.id)), [myNodes]);

  const balanceNodes = useMemo(
    () => [...nodes].sort((a, b) => Number(b.online) - Number(a.online) || b.balanceCredits - a.balanceCredits || a.name.localeCompare(b.name)),
    [nodes],
  );
  const maxBalance = Math.max(1, ...balanceNodes.map((n) => n.balanceCredits));
  const payouts = earnings.payouts || [];
  const shownPayouts = payouts.slice(0, visiblePayouts);

  const saveRate = async (event) => {
    event.preventDefault();
    if (!rateValid) { setRateError('Enter a whole number from 1 to 100000 credits per GPU-hour.'); return; }
    setSaving(true);
    setRateError('');
    try {
      await api.setRate(rateNum);
      showToast(`GPU-hour rate set to ${fmtInt(rateNum)} credits`);
      await refresh();
    } catch (error) {
      setRateError(error.message || 'Could not save the rate.');
    }
    setSaving(false);
  };

  const ratePreviewUsd = Number.isFinite(Number(rateInput)) ? creditsToUsd(Math.max(0, Number(rateInput))) : 0;

  return (
    <>
      <section className="page-head">
        <div className="page-head-copy">
          <div className="eyebrow">
            <span className="live-dot" aria-hidden="true" /> EARNINGS
            <span className="eyebrow-mode">· {demo ? 'DEMO + REAL' : 'REAL NETWORK'}</span>
          </div>
          <h1>Every job pays <span className="hl">the pool.</span></h1>
          <p>Finished jobs pay the node owner {settings.ownerSharePct}% and the network {settings.networkSharePct}%. The same split applies to estimated background mining credits. The ledger records each split, so every balance has a payout history behind it.</p>
        </div>
      </section>

      <div className="warn-card" role="note">
        <AlertTriangle size={18} aria-hidden="true" />
        <div>
          <strong>Demo credits, not money.</strong> 100 credits ≈ $1.00 estimated. Mining credits are estimates, not Monero payouts. There is no cash-out, wallet or payment provider connected. Real payouts need real paying customers — RigShare does not pay real money yet.
        </div>
      </div>

      <div className="earn-summary">
        <div className="earn-card total">
          <div className="k"><TrendingUp size={13} aria-hidden="true" /> Total paid · jobs + mining</div>
          <div className="v">{fmtInt(earnings.totalCredits)} <small>cr</small></div>
          <div className="usd">≈ {fmtUsd(earnings.totalCredits)} estimated · {totals.jobsDone} jobs + {fmtInt(earnings.miningCredits)} cr mining</div>
        </div>
        <div className="earn-card owner">
          <div className="k"><Coins size={13} aria-hidden="true" /> Node owners · {settings.ownerSharePct}%</div>
          <div className="v">{fmtInt(earnings.ownerCredits)} <small>cr</small></div>
          <div className="usd">≈ {fmtUsd(earnings.ownerCredits)} estimated to node owners</div>
        </div>
        <div className="earn-card network">
          <div className="k"><Info size={13} aria-hidden="true" /> Network · {settings.networkSharePct}%</div>
          <div className="v">{fmtInt(earnings.networkCredits)} <small>cr</small></div>
          <div className="usd">≈ {fmtUsd(earnings.networkCredits)} estimated to the network</div>
        </div>
      </div>

      <section className="card rate-card">
        <div className="rate-copy">
          <div className="eyebrow">GPU-HOUR RATE</div>
          <h3>Set the price for new jobs</h3>
          <p>Jobs keep the rate they were posted at. Changing the rate does not change queued jobs, finished jobs or past payouts.</p>
        </div>
        <form className="rate-form" onSubmit={saveRate}>
          <div>
            <div className="rate-input-wrap">
              <input
                className="input"
                type="number"
                min="1"
                max="100000"
                step="1"
                value={rateInput}
                onChange={(event) => { setRateInput(event.target.value); setRateError(''); }}
                aria-label="Credits per GPU-hour"
                disabled={saving}
              />
              <span className="suffix">cr / GPU-h</span>
            </div>
            <div className="rate-usd">≈ {fmtUsd(ratePreviewUsd * 100)} per GPU-hour in demo credits</div>
          </div>
          <button type="submit" className="btn btn-primary" disabled={saving || !rateValid || !rateChanged}>
            {saving ? <LoaderCircle size={15} className="spin" aria-hidden="true" /> : null}
            {saving ? 'Saving…' : rateChanged ? 'Save rate' : 'Rate saved'}
          </button>
        </form>
        {rateError && <div className="form-error rate-error" role="alert">{rateError}</div>}
      </section>

      <div className="section-head">
        <div>
          <h2>Node balances</h2>
          <p>{demo ? 'Demo nodes and real nodes in this view.' : 'Real nodes only.'} Estimated USD uses 100 credits = $1.00. No balance can be withdrawn.</p>
        </div>
        <span className="tag sim">DEMO CREDITS</span>
      </div>

      {balanceNodes.length === 0 ? (
        <section className="card">
          <div className="empty">
            <strong>No nodes to pay yet</strong>
            <span>Share a machine and finish a job to see its balance here.</span>
          </div>
        </section>
      ) : (
        <div className="balance-grid">
          {balanceNodes.map((node) => (
            <article className="balance-card" key={node.id}>
              <div className="balance-top">
                <div>
                  <div className="balance-name">
                    {node.name}
                    <span className={cn('status-dot', node.online ? 'online' : 'offline')} aria-label={node.online ? 'Online' : 'Offline'} />
                    {node.isDemo && <span className="tag demo tiny">Demo</span>}
                    {myNodeIds.has(node.id) && <span className="tag mine tiny">Yours</span>}
                  </div>
                  <div className="balance-loc">
                    {node.city}{node.country ? `, ${node.country}` : ''} · {node.kind === 'agent' ? 'Agent' : node.kind === 'demo' ? 'Demo node' : 'Browser tab'}
                  </div>
                </div>
                <span className="trust-badge" title="Trust score"><ShieldCheck size={11} aria-hidden="true" /> {node.trustScore}</span>
              </div>

              <div className="balance-money">
                <strong>{fmtInt(node.balanceCredits)} cr</strong>
                <span>≈ {fmtUsd(node.balanceCredits)} est. USD</span>
              </div>
              <div className="balance-bar" aria-hidden="true">
                <span style={{ width: `${Math.max(2, Math.round((node.balanceCredits / maxBalance) * 100))}%` }} />
              </div>
              <div className="balance-stats">
                <span>{node.jobsDone} job{node.jobsDone === 1 ? '' : 's'} done</span>
                <span>Rating {node.rating ? node.rating.toFixed(1) : '—'}</span>
                <span>{node.online ? 'Online' : 'Offline'}</span>
              </div>
            </article>
          ))}
        </div>
      )}

      <div className="section-head">
        <div>
          <h2>Payout history</h2>
          <p>Every ledger row: jobs and estimated background mining, with the owner share and the network share for each one.</p>
        </div>
        <span className="tag">{payouts.length} entries</span>
      </div>

      {payouts.length === 0 ? (
        <section className="card">
          <div className="empty">
            <strong>No payouts yet</strong>
            <span>When a job finishes, its 85/15 split shows up here.</span>
          </div>
        </section>
      ) : (
        <section className="card payout-card">
          <div className="table-scroll">
            <table className="payouts">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Job</th>
                  <th>Paid to</th>
                  <th>Type</th>
                  <th className="num">Credits</th>
                  <th className="num">Est. USD</th>
                </tr>
              </thead>
              <tbody>
                {shownPayouts.map((payout) => (
                  <tr key={payout.id}>
                    <td>
                      <div>{fmtDateTime(payout.createdAt)}</div>
                      <div className="p-sub">{timeAgo(payout.createdAt, now)}</div>
                    </td>
                    <td>
                      <div className="p-job">{payout.jobTitle}</div>
                      <div className="p-sub">{payout.source === 'mining' ? 'Mining estimate · demo credits' : payout.isDemo ? 'Demo job · simulated' : 'Real node job · simulated'}</div>
                    </td>
                    <td>
                      <span className="acct">
                        <span className={cn('mini-dot', payout.accountType === 'network' ? 'network' : 'online')} aria-hidden="true" />
                        {payout.nodeName}
                      </span>
                    </td>
                    <td>{payout.accountType === 'node' ? `Node owner (${settings.ownerSharePct}%)` : `Network (${settings.networkSharePct}%)`}</td>
                    <td className={cn('num', payout.accountType === 'node' ? 'credit-pos' : 'credit-net')}>+{fmtInt(payout.amountCredits)} cr</td>
                    <td className="num">≈ {fmtUsd(payout.amountCredits)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {payouts.length > shownPayouts.length && (
            <div className="payout-more">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setVisiblePayouts((count) => count + 10)}>
                Show 10 more of {payouts.length}
              </button>
            </div>
          )}
        </section>
      )}
    </>
  );
}
