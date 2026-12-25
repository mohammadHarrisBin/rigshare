import { useMemo, useState } from 'react';
import {
  AlertTriangle, ArrowRight, CheckCircle2, Clock3, Info, Layers, LoaderCircle, Server, Zap,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { JOB_PRESETS } from '../lib/constants.js';
import {
  clamp, cn, fmtCredits, fmtDateTime, fmtGb, fmtInt, fmtUsd, jobStatusLabel, shortHash, splitPreview, timeAgo,
} from '../lib/format.js';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'running', label: 'Running' },
  { id: 'queued', label: 'Queued' },
  { id: 'done', label: 'Done' },
  { id: 'failed', label: 'Failed' },
];

const STATUS_ICON = { queued: Clock3, running: LoaderCircle, done: CheckCircle2, failed: AlertTriangle };

export function Jobs({ state, demo, now, highlightJob, onJobCreated, showToast }) {
  const { jobs, settings, totals } = state;
  const [title, setTitle] = useState(JOB_PRESETS[0].title);
  const [model, setModel] = useState(JOB_PRESETS[0].model);
  const [vram, setVram] = useState(String(JOB_PRESETS[0].vramGb));
  const [hours, setHours] = useState(String(JOB_PRESETS[0].gpuHours));
  const [presetIndex, setPresetIndex] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('all');
  const [visible, setVisible] = useState(12);

  const rate = settings.pricePerGpuHour;
  const vramNum = Number(vram);
  const hoursNum = Number(hours);
  const vramValid = Number.isFinite(vramNum) && vramNum >= 1 && vramNum <= 512;
  const hoursValid = Number.isFinite(hoursNum) && hoursNum >= 0.1 && hoursNum <= 24;
  const total = vramValid && hoursValid ? Math.max(1, Math.round(rate * hoursNum)) : 0;
  const split = splitPreview(total, settings.ownerSharePct);

  const applyPreset = (index) => {
    const preset = JOB_PRESETS[index];
    setTitle(preset.title);
    setModel(preset.model);
    setVram(String(preset.vramGb));
    setHours(String(preset.gpuHours));
    setPresetIndex(index);
    setError('');
  };

  const submit = async (event) => {
    event.preventDefault();
    if (title.trim().length < 2) { setError('Give the job a name with at least 2 characters.'); return; }
    if (!vramValid) { setError('VRAM need must be between 1 and 512 GB.'); return; }
    if (!hoursValid) { setError('GPU time must be between 0.1 and 24 hours.'); return; }
    setBusy(true);
    setError('');
    try {
      const data = await api.submitJob({
        title: title.trim(),
        model: model.trim() || 'Custom workload',
        vramGb: Math.round(vramNum * 10) / 10,
        gpuHours: Math.round(hoursNum * 100) / 100,
        demo,
        requester: demo ? 'Demo user' : 'Guest',
      });
      onJobCreated(data.job);
      setFilter('all');
      setVisible(12);
    } catch (submitError) {
      setError(submitError.message || 'Could not post the job.');
      showToast(submitError.message || 'Could not post the job.', 'error');
    }
    setBusy(false);
  };

  const counts = useMemo(() => {
    const result = { all: jobs.length, queued: 0, running: 0, done: 0, failed: 0 };
    for (const job of jobs) result[job.status] = (result[job.status] || 0) + 1;
    return result;
  }, [jobs]);

  const filtered = useMemo(
    () => (filter === 'all' ? jobs : jobs.filter((job) => job.status === filter)),
    [jobs, filter],
  );
  const shown = filtered.slice(0, visible);

  const chooseFilter = (id) => { setFilter(id); setVisible(12); };

  return (
    <>
      <section className="page-head">
        <div className="page-head-copy">
          <div className="eyebrow">
            <span className="live-dot" aria-hidden="true" /> JOBS BOARD
            <span className="eyebrow-mode">· {demo ? 'DEMO + REAL' : 'REAL NETWORK'}</span>
          </div>
          <h1>Ask the pool for <span className="hl">GPU time.</span></h1>
          <p>Say what the job needs and how much VRAM it takes. RigShare matches it to an online node with enough free VRAM and moves it from queued to running to done. Every job here is a simulated workload with a SHA-256 result. No AI model runs.</p>
        </div>
      </section>

      <div className="jobs-layout">
        <section className="card job-form-card">
          <div className="card-head">
            <div>
              <h2 className="card-title">Post a job</h2>
              <p className="card-sub">Matches {demo ? 'demo nodes' : 'real nodes'} only.</p>
            </div>
            <span className={cn('scope-badge', demo ? 'demo' : 'real')}>{demo ? 'DEMO' : 'REAL'}</span>
          </div>

          <form className="form-body" onSubmit={submit} noValidate>
            <div className="field">
              <span className="field-label">Quick presets</span>
              <div className="presets">
                {JOB_PRESETS.map((preset, index) => (
                  <button
                    key={preset.label}
                    type="button"
                    className={cn('preset-chip', presetIndex === index && 'active')}
                    onClick={() => applyPreset(index)}
                  >
                    {preset.label} <span>{preset.vramGb} GB</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label htmlFor="job-title">Job name</label>
              <input id="job-title" className="input" type="text" maxLength={80} value={title} onChange={(event) => { setTitle(event.target.value); setError(''); }} placeholder="Run Llama 3 8B · chat batch" disabled={busy} />
            </div>

            <div className="field">
              <label htmlFor="job-model">Model or workload</label>
              <input id="job-model" className="input" type="text" maxLength={100} value={model} onChange={(event) => setModel(event.target.value)} placeholder="org/model-name" disabled={busy} />
            </div>

            <div className="field-row">
              <div className="field">
                <label htmlFor="job-vram">VRAM need</label>
                <div className="input-suffix">
                  <input id="job-vram" className="input" type="number" min="1" max="512" step="1" value={vram} onChange={(event) => { setVram(event.target.value); setPresetIndex(null); setError(''); }} disabled={busy} />
                  <span>GB</span>
                </div>
              </div>
              <div className="field">
                <label htmlFor="job-hours">GPU time</label>
                <div className="input-suffix">
                  <input id="job-hours" className="input" type="number" min="0.1" max="24" step="0.1" value={hours} onChange={(event) => { setHours(event.target.value); setPresetIndex(null); setError(''); }} disabled={busy} />
                  <span>h</span>
                </div>
              </div>
            </div>

            <div className="price-preview">
              <div>
                <div className="label">Price at {fmtInt(rate)} cr / GPU-hour</div>
                <div className="price">{fmtInt(total)} cr <small>≈ {fmtUsd(total)}</small></div>
              </div>
              <div className="split">
                Owner +{fmtInt(split.owner)} cr<br />
                Network +{fmtInt(split.network)} cr
              </div>
            </div>

            <div className={cn('scope-note', demo ? 'demo' : 'real')}>
              <Info size={14} aria-hidden="true" />
              <span>
                {demo
                  ? 'Demo mode is on. This job is sample data and matches demo nodes only.'
                  : 'Real mode. This job matches real nodes only, and the workload is still simulated. If no online node has enough free VRAM, it waits in the queue.'}
              </span>
            </div>

            {error && <div className="form-error" role="alert">{error}</div>}

            <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
              {busy ? <LoaderCircle size={16} className="spin" aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
              {busy ? 'Posting job…' : 'Post job'}
            </button>
            <p className="form-footnote">Prices are locked when a job is posted. 100 demo credits ≈ $1.00 estimated. No real money changes hands.</p>
          </form>
        </section>

        <section className="card jobs-card">
          <div className="card-head jobs-head">
            <div>
              <h2 className="card-title">Jobs queue</h2>
              <p className="card-sub">
                {counts.running} running · {counts.queued} queued · {counts.done} finished{counts.failed ? ` · ${counts.failed} failed` : ''}
              </p>
            </div>
            <div className="job-filters" role="tablist" aria-label="Filter jobs by status">
              {FILTERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={filter === item.id}
                  className={cn('filter-btn', filter === item.id && 'active')}
                  onClick={() => chooseFilter(item.id)}
                >
                  {item.label} <span>{counts[item.id] ?? 0}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="jobs-list">
            {shown.length === 0 && (
              <div className="empty jobs-empty">
                <strong>{jobs.length === 0 ? 'No jobs in this view yet' : `No ${filter} jobs`}</strong>
                <span>{jobs.length === 0 ? 'Post a job on the left. It starts as soon as a node has enough free VRAM.' : 'Try another filter or post a new job.'}</span>
              </div>
            )}

            {shown.map((job) => {
              const StatusIcon = STATUS_ICON[job.status] || Clock3;
              const jobTotal = job.credits > 0 ? job.credits : Math.max(1, Math.round(job.pricePerGpuHour * job.gpuHours));
              const progress = job.status === 'running'
                ? clamp((now - job.startedAt) / Math.max(1, job.runMs), 0, 1)
                : 0;
              return (
                <article className={cn('job-item', highlightJob === job.id && 'highlight')} key={job.id} data-job-id={job.id}>
                  <div className="job-top">
                    <div className="job-main">
                      <div className="job-title-row">
                        <h3 className="job-title">{job.title}</h3>
                        <span className={cn('status-badge', job.status)}>
                          <StatusIcon size={11} className={job.status === 'running' ? 'spin' : ''} aria-hidden="true" />
                          {jobStatusLabel(job.status)}
                        </span>
                        <span className="tag sim" title="Simulated workload: wait, then SHA-256. No AI model runs.">Simulated</span>
                        {job.isDemo && <span className="tag demo">Demo</span>}
                      </div>
                      <div className="job-model">{job.model}</div>
                    </div>
                    <div className="job-price">
                      <strong>{fmtCredits(jobTotal)}</strong>
                      <span>{job.status === 'done' ? `≈ ${fmtUsd(job.credits)} paid` : `≈ ${fmtUsd(jobTotal)} at ${fmtInt(job.pricePerGpuHour)} cr/GPU-h`}</span>
                    </div>
                  </div>

                  <div className="job-specs">
                    <span className="job-spec"><Layers size={13} aria-hidden="true" /> Needs {fmtGb(job.vramGb)} GB VRAM</span>
                    <span className="job-spec"><Clock3 size={13} aria-hidden="true" /> {job.gpuHours} GPU-h</span>
                    {job.nodeId && <span className="job-spec"><Server size={13} aria-hidden="true" /> {job.nodeName || 'Node'}</span>}
                    <span className="job-spec"><Zap size={13} aria-hidden="true" /> {job.requester}</span>
                  </div>

                  {job.status === 'running' && (
                    <>
                      <div className="job-progress" role="progressbar" aria-label="Simulated job progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
                        <span style={{ width: `${Math.max(3, Math.round(progress * 100))}%` }} />
                      </div>
                      <div className="job-running-note">
                        Running a simulated workload on {job.nodeName || 'a node'} · {Math.round(progress * 100)}% · returns a SHA-256 result
                      </div>
                    </>
                  )}

                  {job.status === 'queued' && (
                    <div className="job-queued-note">
                      Waiting for an online node with {fmtGb(job.vramGb)} GB free VRAM{job.isDemo ? ' in the demo pool' : ''}. It starts by itself when one is free.
                    </div>
                  )}

                  {job.status === 'failed' && (
                    <div className="job-error-note">
                      {job.error || 'The job failed.'} No payout was made.
                    </div>
                  )}

                  {job.status === 'done' && (
                    <div className="job-result">
                      <span>Result hash</span>
                      <code className="hash" title={job.resultHash}>{shortHash(job.resultHash, 14, 6)}</code>
                      <span>Rating <strong>{job.rating ? job.rating.toFixed(1) : '—'}</strong></span>
                      <span>Node <strong>+{fmtInt(job.ownerCredits)} cr</strong></span>
                      <span>Network <strong>+{fmtInt(job.networkCredits)} cr</strong></span>
                    </div>
                  )}

                  <div className="job-foot">
                    <span>
                      Queued {timeAgo(job.createdAt, now)}
                      {job.startedAt ? ` · started ${timeAgo(job.startedAt, now)}` : ''}
                      {job.finishedAt ? ` · finished ${timeAgo(job.finishedAt, now)}` : ''}
                    </span>
                    <span>
                      {job.status === 'done' ? `Settled ${fmtDateTime(job.finishedAt)}` : job.status === 'failed' ? `Failed ${fmtDateTime(job.finishedAt)}` : job.status === 'running' ? `Started ${fmtDateTime(job.startedAt)}` : 'In queue'}
                    </span>
                  </div>
                </article>
              );
            })}

            {filtered.length > shown.length && (
              <div className="jobs-more">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setVisible((count) => count + 12)}>
                  Show {Math.min(12, filtered.length - shown.length)} more of {filtered.length}
                </button>
              </div>
            )}
          </div>
        </section>
      </div>

      <div className="jobs-bottom-note">
        <Info size={14} aria-hidden="true" />
        <span>
          {totals.jobsRunning} job{totals.jobsRunning === 1 ? '' : 's'} running now. Real jobs need a real node with enough free VRAM and an open browser tab or a connected agent. Demo jobs run on the server and finish by themselves.
        </span>
      </div>
    </>
  );
}
