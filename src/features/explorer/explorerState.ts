export function sourceIsAvailable(
  sources: { name: string; status: string }[],
  name: string,
) {
  const source = sources.find((item) => item.name === name);
  if (!source) return false;
  return !/unavailable|offline|unreachable/i.test(source.status);
}

export function explorerResultState(input: {
  sourceAvailable: boolean;
  error: boolean;
  loading: boolean;
  seriesCount: number;
}): "unavailable" | "error" | "loading" | "empty" | "ready" {
  if (!input.sourceAvailable) return "unavailable";
  if (input.error) return "error";
  if (input.loading) return "loading";
  if (input.seriesCount === 0) return "empty";
  return "ready";
}
