// Payout ledger rules. All amounts are integer demo credits.
// 100 credits = $1.00 estimated (demo only, not real money).

export const OWNER_SHARE = 0.85;
export const NETWORK_SHARE = 0.15;
export const CREDITS_PER_USD = 100;
export const MIN_RATE = 1;
export const MAX_RATE = 100000;
export const DEFAULT_RATE = 120;

export function splitPayment(totalCredits, ownerShare = OWNER_SHARE) {
  const total = Math.max(0, Math.round(Number(totalCredits) || 0));
  const share = Math.min(1, Math.max(0, Number(ownerShare)));
  const ownerCredits = Math.max(0, Math.min(total, Math.round(total * share)));
  return { totalCredits: total, ownerCredits, networkCredits: total - ownerCredits };
}

export function jobCredits(rateCredits, gpuHours) {
  const rate = Number(rateCredits);
  const hours = Number(gpuHours);
  if (!Number.isFinite(rate) || rate <= 0 || !Number.isFinite(hours) || hours <= 0) return 0;
  return Math.max(1, Math.round(rate * hours));
}

export function creditsToUsd(credits) {
  return Math.round(Number(credits) || 0) / CREDITS_PER_USD;
}

export function normalizeRate(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) throw new RangeError('Rate must be a number');
  const rate = Math.round(n);
  if (rate < MIN_RATE || rate > MAX_RATE) throw new RangeError(`Rate must be between ${MIN_RATE} and ${MAX_RATE} credits per GPU-hour`);
  return rate;
}

export function buildPayoutEntries({ jobId, nodeId, totalCredits, ownerShare = OWNER_SHARE, isDemo = false, createdAt = Date.now() }) {
  const split = splitPayment(totalCredits, ownerShare);
  return [
    { jobId, nodeId, accountType: 'node', amountCredits: split.ownerCredits, isDemo: Boolean(isDemo), createdAt },
    { jobId, nodeId: null, accountType: 'network', amountCredits: split.networkCredits, isDemo: Boolean(isDemo), createdAt },
  ];
}
