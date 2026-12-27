export const severityRank: Record<string, number> = {
  Critical: 0,
  P1: 0,
  Warning: 1,
  P2: 1,
  Info: 2,
  P3: 2,
};

export function compareSeverity(a: string, b: string) {
  return (severityRank[a] ?? 9) - (severityRank[b] ?? 9);
}

export function firingFirst(a: string, b: string) {
  if (a === b) return 0;
  if (a === "Firing") return -1;
  if (b === "Firing") return 1;
  return a.localeCompare(b);
}
