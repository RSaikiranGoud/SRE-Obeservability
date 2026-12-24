export function LiveId({ id }: { id: string }) {
  return (
    <code className="live-id" title={id}>
      {id}
    </code>
  );
}

export function ResourceLabel({
  resource,
  compact,
}: {
  resource: string;
  compact?: string;
}) {
  return (
    <span className="resource-label" title={resource}>
      {compact || resource}
    </span>
  );
}
