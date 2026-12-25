import { useEffect, useState } from 'react';
import { ArrowUpRight, MapPin, ShieldCheck } from 'lucide-react';
import { WORLD_PATH } from '../lib/world.js';
import { cn, fmtGb } from '../lib/format.js';

export function WorldMap({ nodes, myNodeIds, onJoin }) {
  const located = nodes.filter((n) => Number.isFinite(n.lat) && Number.isFinite(n.lon));
  const [selectedId, setSelectedId] = useState(null);

  useEffect(() => {
    if (selectedId && nodes.some((n) => n.id === selectedId)) return;
    const pick = located.find((n) => myNodeIds?.has(n.id)) || located.find((n) => n.online) || located[0] || null;
    setSelectedId(pick ? pick.id : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, selectedId]);

  const selected = nodes.find((n) => n.id === selectedId) || null;
  const countries = new Set(nodes.map((n) => n.country).filter(Boolean)).size;

  return (
    <section className="card map-card">
      <div className="card-head">
        <div>
          <h2 className="card-title">Pool map</h2>
          <p className="card-sub">
            {nodes.length
              ? `${nodes.length} node${nodes.length === 1 ? '' : 's'} · ${countries} cit${countries === 1 ? 'y' : 'ies'} · location comes from each node`
              : 'No nodes in this view yet'}
          </p>
        </div>
        <div className="legend" aria-label="Map legend">
          <span><i className="legend-dot online" />Online</span>
          <span><i className="legend-dot offline" />Offline</span>
          <span><i className="legend-dot mine" />Yours</span>
        </div>
      </div>

      <div className="map-stage">
        <div className="map-canvas">
          <svg className="map-svg" viewBox="0 0 1000 500" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
            <path className="land" d={WORLD_PATH} />
          </svg>

          {located.map((node) => {
            const isMine = Boolean(myNodeIds?.has(node.id));
            return (
              <button
                key={node.id}
                type="button"
                className={cn('map-pin', node.online ? 'online' : 'offline', isMine && 'mine', selectedId === node.id && 'selected')}
                style={{ left: `${((node.lon + 180) / 360) * 100}%`, top: `${((90 - node.lat) / 180) * 100}%` }}
                onClick={() => setSelectedId(node.id)}
                aria-label={`${node.name} in ${node.city}${node.online ? '' : ', offline'}`}
                aria-pressed={selectedId === node.id}
              >
                <span className="pulse" aria-hidden="true" />
                <span className="dot" aria-hidden="true" />
                <span className="pin-label">{node.city}</span>
              </button>
            );
          })}

          {nodes.length === 0 && (
            <div className="map-empty">
              <strong>No real nodes yet</strong>
              <span>Turn on Demo data to see a sample pool, or add this machine.</span>
              <button type="button" className="btn btn-primary btn-sm" onClick={onJoin}>
                Share my machine <ArrowUpRight size={14} />
              </button>
            </div>
          )}
        </div>
      </div>

      {selected ? (
        <div className="map-detail">
          <span className={cn('status-dot', selected.online ? 'online' : 'offline')} aria-hidden="true" />
          <div className="map-detail-main">
            <div className="map-detail-name">
              {selected.name}
              {selected.isDemo && <span className="tag demo">Demo</span>}
              {myNodeIds?.has(selected.id) && <span className="tag mine">Yours</span>}
              {selected.dryRun && <span className="tag">Dry run</span>}
            </div>
            <div className="map-detail-sub">
              <MapPin size={12} aria-hidden="true" />
              {selected.city}{selected.country ? `, ${selected.country}` : ''} · {selected.online ? 'Online' : 'Offline'}
            </div>
          </div>
          <div className="map-detail-specs">
            {selected.gpuCount > 0
              ? `${selected.gpuCount > 1 ? `${selected.gpuCount}× ` : ''}${selected.gpuName} · ${fmtGb(selected.vramGb)} GB VRAM (${fmtGb(selected.freeVramGb)} free)`
              : selected.gpuName}
            {' · '}{selected.cpuCores} cores · {fmtGb(selected.ramGb)} GB RAM
          </div>
          <div className="trust-pill" title="Trust score: uptime, completed jobs and rating">
            <ShieldCheck size={13} aria-hidden="true" /> Trust {selected.trustScore}
          </div>
        </div>
      ) : (
        <div className="map-detail map-detail-empty">Add a machine to see its hardware and location here.</div>
      )}

      {nodes.length > 0 && (
        <div className="map-chips" aria-label="Nodes on the map">
          {nodes.map((node) => (
            <button
              key={node.id}
              type="button"
              className={cn('map-chip', selectedId === node.id && 'selected')}
              onClick={() => setSelectedId(node.id)}
              title={`${node.name} · ${node.city}`}
            >
              <span className={cn('mini-dot', node.online ? 'online' : 'offline', myNodeIds?.has(node.id) && 'mine')} aria-hidden="true" />
              {node.city}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
