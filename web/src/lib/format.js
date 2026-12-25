export function cn(...parts) {
  return parts.filter(Boolean).join(' ');
}

const intFmt = new Intl.NumberFormat('en-US');

export function fmtInt(value) {
  return intFmt.format(Math.round(Number(value) || 0));
}

export function fmtGb(value) {
  const n = Number(value) || 0;
  if (n >= 100 || Number.isInteger(n)) return fmtInt(n);
  return n.toLocaleString('en-US', { maximumFractionDigits: 1 });
}

export function fmtCredits(credits) {
  return `${fmtInt(credits)} cr`;
}

export function creditsToUsd(credits) {
  return (Number(credits) || 0) / 100;
}

export function fmtUsd(credits) {
  return `$${creditsToUsd(credits).toFixed(2)}`;
}

export function fmtUptime(seconds) {
  const sec = Math.max(0, Math.floor(Number(seconds) || 0));
  if (sec < 1) return '—';
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m`;
  return `${sec}s`;
}

export function timeAgo(timestamp, now = Date.now()) {
  const diff = Math.max(0, now - Number(timestamp || 0));
  if (diff < 5000) return 'just now';
  if (diff < 60_000) return `${Math.floor(diff / 1000)}s ago`;
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return `${Math.floor(diff / 86_400_000)}d ago`;
}

export function fmtDateTime(timestamp) {
  if (!timestamp) return '—';
  return new Date(timestamp).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function shortHash(hash, head = 10, tail = 4) {
  if (!hash) return '—';
  if (hash.length <= head + tail + 1) return hash;
  return `${hash.slice(0, head)}…${hash.slice(-tail)}`;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function splitPreview(totalCredits, ownerSharePct = 85) {
  const total = Math.max(0, Math.round(Number(totalCredits) || 0));
  const owner = Math.max(0, Math.min(total, Math.round((total * ownerSharePct) / 100)));
  return { total, owner, network: total - owner };
}

export function nodeSpecs(node) {
  const parts = [];
  const gpu = node.gpuCount > 1 ? `${node.gpuName} × ${node.gpuCount}` : node.gpuName;
  if (node.gpuCount > 0) {
    parts.push(gpu);
    parts.push(`${fmtGb(node.freeVramGb)} of ${fmtGb(node.vramGb)} GB VRAM free`);
  } else {
    parts.push(node.gpuName || 'No GPU');
    parts.push('CPU + RAM only');
  }
  parts.push(`${node.cpuCores} cores`);
  parts.push(`${fmtGb(node.ramGb)} GB RAM`);
  return parts;
}

export function jobStatusLabel(status) {
  return { queued: 'Queued', running: 'Running', done: 'Done', failed: 'Failed' }[status] || status;
}
