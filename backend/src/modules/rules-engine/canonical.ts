import { createHash } from 'crypto';

/** Deterministically serialize a JSON value with sorted object keys (stable across runs). */
export function canonicalize(value: unknown): string {
  return JSON.stringify(sortDeep(value));
}

function sortDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortDeep);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = sortDeep((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

/** sha-256 of the canonical form — the pinning/integrity proof stored on RuleSet.hash. */
export function ruleSetHash(rulesJson: unknown): string {
  return createHash('sha256').update(canonicalize(rulesJson)).digest('hex');
}
