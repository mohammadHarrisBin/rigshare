import {
  Activity, AlertTriangle, CheckCircle2, Clock3, Play, Radio, RefreshCw, Server, WifiOff,
} from 'lucide-react';
import { cn, timeAgo } from '../lib/format.js';

const VISUALS = {
  node_joined: { Icon: Server, cls: 'joined', label: 'Node joined' },
  node_upgraded: { Icon: RefreshCw, cls: 'joined', label: 'Agent connected' },
  node_online: { Icon: Radio, cls: 'joined', label: 'Node online' },
  node_offline: { Icon: WifiOff, cls: 'queued', label: 'Node offline' },
  job_submitted: { Icon: Clock3, cls: 'queued', label: 'Job queued' },
  job_started: { Icon: Play, cls: 'started', label: 'Job started' },
  job_finished: { Icon: CheckCircle2, cls: 'done', label: 'Job finished' },
  job_failed: { Icon: AlertTriangle, cls: 'failed', label: 'Job failed' },
};

export function LiveFeed({ events, now, wsLive }) {
  return (
    <section className="card feed-card">
      <div className="card-head">
        <div>
          <h2 className="card-title">Live feed</h2>
          <p className="card-sub">Nodes joining, jobs starting and finishing.</p>
        </div>
        <span className={cn('live-pill', !wsLive && 'off')} title={wsLive ? 'Connected for live updates' : 'Reconnecting; polling still works'}>
          <span className="live-dot" aria-hidden="true" />
          {wsLive ? 'LIVE' : 'SYNCING'}
        </span>
      </div>
      <div className="feed-list" role="log" aria-label="Live events">
        {events.length === 0 && (
          <div className="empty">
            <strong>No events yet</strong>
            <span>Join a machine or post a job to start the feed.</span>
          </div>
        )}
        {events.map((event) => {
          const visual = VISUALS[event.type] || { Icon: Activity, cls: '', label: 'Event' };
          const { Icon } = visual;
          return (
            <div className="feed-item" key={event.id}>
              <span className={cn('feed-icon', visual.cls)} aria-hidden="true"><Icon size={15} strokeWidth={1.9} /></span>
              <div className="feed-body">
                <div className="feed-msg">{event.message}</div>
                <div className="feed-meta">
                  <span>{timeAgo(event.createdAt, now)}</span>
                  <span>·</span>
                  <span>{visual.label}</span>
                  {event.isDemo && <span className="tag demo tiny">Demo</span>}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
