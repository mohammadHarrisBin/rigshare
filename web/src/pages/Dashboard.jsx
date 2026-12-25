import { Play, RotateCcw, Share2 } from 'lucide-react';
import { StatStrip } from '../components/StatStrip.jsx';
import { WorldMap } from '../components/WorldMap.jsx';
import { LiveFeed } from '../components/LiveFeed.jsx';
import { YourShare } from '../components/YourShare.jsx';
import { TopRigs } from '../components/TopRigs.jsx';
import { PoolCard } from '../components/PoolCard.jsx';

export function Dashboard({
  state, demo, now, wsLive, myNodes, creds, onJoin, navigate, copyText, linkAgent, resetDemo,
}) {
  const { totals, nodes, events, settings, mining } = state;
  const myNodeIds = new Set(myNodes.map((n) => n.id));

  return (
    <>
      <section className="page-head">
        <div className="page-head-copy">
          <div className="eyebrow">
            <span className="live-dot" aria-hidden="true" />
            SHARED DATA CENTER
            <span className="eyebrow-mode">· {demo ? 'DEMO + REAL' : 'REAL NETWORK'}</span>
          </div>
          <h1>Idle rigs, <span className="hl">pooled.</span></h1>
          <p>RigShare pools the unused GPU, VRAM, CPU cores and RAM of its members into one shared data center. Join from your browser, or run the agent on any machine.</p>
        </div>
        <div className="head-actions">
          <button type="button" className="btn btn-primary btn-lg" onClick={onJoin}>
            <Share2 size={17} aria-hidden="true" /> Share my machine
          </button>
          <button type="button" className="btn btn-ghost btn-lg" onClick={() => navigate('jobs')}>
            <Play size={16} aria-hidden="true" /> Submit a job
          </button>
        </div>
      </section>

      {demo && (
        <div className="demo-banner" role="note">
          <span className="demo-banner-tag">DEMO</span>
          <span>Demo mode is on. These nodes, jobs and credits are sample data. Switch off “Demo data” to see only the real network.</span>
          <button type="button" className="mini-link" onClick={resetDemo}>
            <RotateCcw size={13} aria-hidden="true" /> Reset demo
          </button>
        </div>
      )}

      <StatStrip totals={totals} />

      <div className="dash-grid">
        <div className="span-8 map-col">
          <WorldMap nodes={nodes} myNodeIds={myNodeIds} onJoin={onJoin} />
        </div>
        <div className="span-4 feed-col">
          <LiveFeed events={events} now={now} wsLive={wsLive} />
        </div>
        <div className="span-5 share-col">
          <YourShare myNodes={myNodes} creds={creds} onJoin={onJoin} linkAgent={linkAgent} copyText={copyText} />
        </div>
        <div className="span-4 top-col">
          <TopRigs nodes={nodes} />
        </div>
        <div className="span-3 pool-col">
          <PoolCard settings={settings} mining={mining} onOpenEarnings={() => navigate('earnings')} onOpenMining={() => navigate('mining')} />
        </div>
      </div>
    </>
  );
}
