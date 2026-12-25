// Turns database rows into the JSON shape the web app uses.

import { CREDITS_PER_USD, creditsToUsd, NETWORK_SHARE, OWNER_SHARE } from './ledger.mjs';
import { freeVramGb, isOnline, nodeUptimePct, reservedVramGb, trustScore } from './matching.mjs';

function round1(value) {
  return Math.round((Number(value) || 0) * 10) / 10;
}

export function buildState(store, { includeDemo = true, now = Date.now(), offlineMs = 45_000 } = {}) {
  const rawNodes = store.listNodes({ includeDemo });
  const rawJobs = store.listJobs({ includeDemo, limit: 100 });
  const rawEvents = store.listEvents({ includeDemo, limit: 60 });
  const ledger = store.listLedger({ includeDemo });
  const runningAll = store.listRunningJobs();
  const rate = store.getRate();

  const nodeName = new Map(rawNodes.map((n) => [n.id, n.name]));
  const nodeBalances = new Map();
  let ownerCredits = 0;
  let networkCredits = 0;
  for (const entry of ledger) {
    if (entry.account_type === 'node' && entry.node_id) {
      nodeBalances.set(entry.node_id, (nodeBalances.get(entry.node_id) || 0) + entry.amount_credits);
      ownerCredits += entry.amount_credits;
    } else if (entry.account_type === 'network') {
      networkCredits += entry.amount_credits;
    }
  }

  const nodes = rawNodes.map((n) => {
    const online = isOnline(n, now, offlineMs);
    const reserved = reservedVramGb(n.id, runningAll);
    const free = freeVramGb(n, runningAll);
    const balanceCredits = nodeBalances.get(n.id) || 0;
    return {
      id: n.id,
      name: n.name,
      kind: n.kind,
      isDemo: Boolean(n.is_demo),
      gpuName: n.gpu_name,
      gpuCount: n.gpu_count,
      vramGb: round1(n.vram_gb),
      cpuCores: n.cpu_cores,
      cpuName: n.cpu_name,
      ramGb: round1(n.ram_gb),
      os: n.os,
      city: n.city,
      country: n.country,
      lat: n.lat,
      lon: n.lon,
      dryRun: Boolean(n.dry_run),
      jobsEnabled: Boolean(n.jobs_enabled),
      online,
      lastSeen: n.last_seen,
      joinedAt: n.joined_at,
      uptimeSeconds: Math.round(n.uptime_seconds || 0),
      uptimePct: round1(nodeUptimePct(n, now, offlineMs)),
      jobsDone: n.jobs_done || 0,
      jobsFailed: n.jobs_failed || 0,
      rating: n.rating_count > 0 ? round1(n.rating_sum / n.rating_count) : null,
      trustScore: trustScore(n, now, offlineMs),
      reservedVramGb: round1(reserved),
      freeVramGb: round1(free),
      balanceCredits,
      estimatedUsd: creditsToUsd(balanceCredits),
      transport: n.transport,
    };
  });
  const nodeById = new Map(nodes.map((n) => [n.id, n]));

  const ledgerByJob = new Map();
  for (const entry of ledger) {
    const item = ledgerByJob.get(entry.job_id) || { ownerCredits: 0, networkCredits: 0 };
    if (entry.account_type === 'node') item.ownerCredits += entry.amount_credits;
    else item.networkCredits += entry.amount_credits;
    ledgerByJob.set(entry.job_id, item);
  }

  const jobs = rawJobs.map((j) => {
    const node = j.node_id ? nodeById.get(j.node_id) : null;
    const split = ledgerByJob.get(j.id);
    return {
      id: j.id,
      title: j.title,
      model: j.model,
      vramGb: round1(j.vram_gb),
      gpuHours: round1(j.gpu_hours),
      status: j.status,
      isDemo: Boolean(j.is_demo),
      requester: j.requester,
      nodeId: j.node_id,
      nodeName: node ? node.name : (j.node_id ? nodeName.get(j.node_id) || null : null),
      resultHash: j.result_hash,
      pricePerGpuHour: j.price_per_gpu_hour,
      credits: j.credits || 0,
      ownerCredits: split ? split.ownerCredits : (j.status === 'done' ? Math.round((j.credits || 0) * OWNER_SHARE) : 0),
      networkCredits: split ? split.networkCredits : (j.status === 'done' ? (j.credits || 0) - Math.round((j.credits || 0) * OWNER_SHARE) : 0),
      rating: j.rating,
      runMs: j.run_ms,
      error: j.error,
      createdAt: j.created_at,
      startedAt: j.started_at,
      finishedAt: j.finished_at,
      simulated: true,
    };
  });

  const events = rawEvents.map((e) => ({
    id: e.id, type: e.type, message: e.message, nodeId: e.node_id, jobId: e.job_id,
    isDemo: Boolean(e.is_demo), createdAt: e.created_at,
  }));

  const jobByI = new Map(rawJobs.map((j) => [j.id, j]));
  const payouts = ledger.map((e) => {
    const job = jobByI.get(e.job_id);
    let nodeNameForEntry = null;
    if (e.account_type === 'network') nodeNameForEntry = 'RigShare network';
    else if (e.node_id && nodeById.has(e.node_id)) nodeNameForEntry = nodeById.get(e.node_id).name;
    else if (e.node_id) nodeNameForEntry = nodeName.get(e.node_id) || 'Node';
    return {
      id: e.id, jobId: e.job_id, jobTitle: job?.title || 'Finished job', nodeId: e.node_id,
      nodeName: nodeNameForEntry || 'Node', accountType: e.account_type, amountCredits: e.amount_credits,
      estimatedUsd: creditsToUsd(e.amount_credits), isDemo: Boolean(e.is_demo), createdAt: e.created_at,
    };
  });

  const onlineNodes = nodes.filter((n) => n.online);
  const totals = {
    nodes: nodes.length,
    onlineNodes: onlineNodes.length,
    offlineNodes: nodes.length - onlineNodes.length,
    gpus: onlineNodes.reduce((sum, n) => sum + n.gpuCount, 0),
    vramGb: round1(onlineNodes.reduce((sum, n) => sum + n.vramGb, 0)),
    freeVramGb: round1(onlineNodes.reduce((sum, n) => sum + n.freeVramGb, 0)),
    usedVramGb: round1(onlineNodes.reduce((sum, n) => sum + n.reservedVramGb, 0)),
    cpuCores: onlineNodes.reduce((sum, n) => sum + n.cpuCores, 0),
    ramGb: round1(onlineNodes.reduce((sum, n) => sum + n.ramGb, 0)),
    jobsDone: nodes.reduce((sum, n) => sum + n.jobsDone, 0),
    jobsRunning: jobs.filter((j) => j.status === 'running').length,
    jobsQueued: jobs.filter((j) => j.status === 'queued').length,
    jobsFailed: jobs.filter((j) => j.status === 'failed').length,
    totalCreditsPaid: ownerCredits + networkCredits,
    ownerCredits,
    networkCredits,
    totalEstimatedUsd: creditsToUsd(ownerCredits + networkCredits),
    ownerEstimatedUsd: creditsToUsd(ownerCredits),
    networkEstimatedUsd: creditsToUsd(networkCredits),
    uptimeSec: nodes.length ? Math.max(0, Math.round((now - Math.min(...nodes.map((n) => n.joinedAt))) / 1000)) : 0,
  };

  return {
    demo: Boolean(includeDemo),
    serverTime: now,
    settings: {
      pricePerGpuHour: rate,
      pricePerGpuHourUsd: creditsToUsd(rate),
      ownerSharePct: Math.round(OWNER_SHARE * 100),
      networkSharePct: Math.round(NETWORK_SHARE * 100),
      creditsPerUsd: CREDITS_PER_USD,
      networkShare: NETWORK_SHARE,
    },
    totals,
    nodes,
    jobs,
    events,
    earnings: {
      ownerCredits,
      networkCredits,
      totalCredits: ownerCredits + networkCredits,
      ownerEstimatedUsd: creditsToUsd(ownerCredits),
      networkEstimatedUsd: creditsToUsd(networkCredits),
      totalEstimatedUsd: creditsToUsd(ownerCredits + networkCredits),
      payouts,
    },
  };
}
