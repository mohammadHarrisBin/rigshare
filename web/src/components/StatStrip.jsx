import { Boxes, Clock3, Cpu, Layers, MemoryStick, Radio } from 'lucide-react';
import { fmtGb, fmtInt, fmtUptime } from '../lib/format.js';

export function StatStrip({ totals }) {
  const items = [
    { key: 'gpus', label: 'GPUs shared', Icon: Boxes, value: fmtInt(totals.gpus), unit: '', foot: totals.onlineNodes ? `from ${totals.onlineNodes} online node${totals.onlineNodes === 1 ? '' : 's'}` : 'no online nodes', text: true },
    { key: 'vram', label: 'Total VRAM', Icon: Layers, value: fmtGb(totals.vramGb), unit: 'GB', foot: `${fmtGb(totals.freeVramGb)} GB free now`, accent: true, text: true },
    { key: 'cpu', label: 'CPU cores', Icon: Cpu, value: fmtInt(totals.cpuCores), unit: '', foot: 'logical cores pooled', text: true },
    { key: 'ram', label: 'Total RAM', Icon: MemoryStick, value: fmtGb(totals.ramGb), unit: 'GB', foot: 'system memory pooled', text: true },
    { key: 'nodes', label: 'Nodes online', Icon: Radio, value: fmtInt(totals.onlineNodes), unit: totals.nodes ? `/ ${totals.nodes}` : '', foot: totals.nodes ? `${totals.offlineNodes} offline` : 'no nodes yet', text: true },
    { key: 'uptime', label: 'Uptime', Icon: Clock3, value: fmtUptime(totals.uptimeSec), unit: '', foot: 'since the first node joined', text: false },
  ];

  return (
    <section className="stats" aria-label="Pool totals">
      {items.map(({ key, label, Icon, value, unit, foot, accent, text }) => (
        <div key={key} className={`stat${accent ? ' accent' : ''}`}>
          <div className="stat-top">
            <span>{label}</span>
            <Icon size={15} strokeWidth={1.8} className="stat-icon" aria-hidden="true" />
          </div>
          <div className={`stat-value${text ? '' : ' is-uptime'}`}>
            <span>{value}</span>
            {unit && <span className="stat-unit">{unit}</span>}
          </div>
          <div className="stat-foot">{foot}</div>
        </div>
      ))}
    </section>
  );
}
