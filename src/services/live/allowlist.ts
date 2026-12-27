const UUID =
  "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";

const GET_PATHS = [
  /^\/api\/sentinel\/health$/,
  /^\/api\/sentinel\/ready$/,
  /^\/api\/sentinel\/session$/,
  /^\/api\/v1\/metrics\/status$/,
  /^\/api\/v1\/anomalies$/,
  /^\/api\/v1\/incidents$/,
  new RegExp(`^/api/v1/incidents/${UUID}$`),
  new RegExp(`^/api/v1/incidents/${UUID}/investigation$`),
  new RegExp(`^/api/v1/incidents/${UUID}/logs$`),
  /^\/api\/v1\/investigation\/models$/,
  /^\/api\/v1\/datasources$/,
  /^\/api\/v1\/intelligence$/,
  /^\/api\/v1\/intelligence\/fixtures$/,
  /^\/api\/v1\/detectors\/shadow$/,
  /^\/api\/v1\/telemetry\/catalogue$/,
  /^\/api\/v1\/telemetry\/query$/,
  /^\/api\/v1\/alerts$/,
  /^\/api\/v1\/inventory$/,
  /^\/api\/v1\/clusters$/,
  /^\/api\/v1\/copilot\/models$/,
  /^\/api\/v1\/copilot\/conversations$/,
  new RegExp(`^/api/v1/copilot/conversations/${UUID}$`),
  /^\/api\/v1\/integrations\/jira$/,
  /^\/api\/v1\/integrations\/jira\/projects$/,
  /^\/api\/v1\/integrations\/jira\/issue-types$/,
  new RegExp(`^/api/v1/incidents/${UUID}/jira$`),
];

const POST_PATHS = [
  /^\/api\/v1\/analysis\/run$/,
  new RegExp(`^/api/v1/incidents/${UUID}/investigate$`),
  /^\/api\/v1\/datasources\/[a-z0-9_-]+\/test$/,
  /^\/api\/v1\/copilot\/conversations$/,
  new RegExp(`^/api/v1/copilot/conversations/${UUID}/messages$`),
  new RegExp(`^/api/v1/copilot/conversations/${UUID}/archive$`),
  new RegExp(`^/api/v1/copilot/conversations/${UUID}/delete$`),
  /^\/api\/v1\/integrations\/jira\/test$/,
  new RegExp(`^/api/v1/incidents/${UUID}/jira/preview$`),
  new RegExp(`^/api/v1/incidents/${UUID}/jira/create$`),
  new RegExp(`^/api/v1/incidents/${UUID}/jira/link$`),
  new RegExp(`^/api/v1/incidents/${UUID}/jira/refresh$`),
];

const LIST_QUERY_KEYS = new Set(["limit", "offset", "status", "cluster", "environment"]);
const INCIDENT_STATUSES = new Set(["open", "resolved", "retired"]);

export function splitLivePath(path: string): { pathname: string; query: string } {
  const index = path.indexOf("?");
  if (index === -1) return { pathname: path, query: "" };
  return { pathname: path.slice(0, index), query: path.slice(index + 1) };
}

function queryAllowed(pathname: string, query: string): boolean {
  if (!query) return true;
  if (pathname === "/api/v1/telemetry/catalogue" || pathname === "/api/v1/alerts") return query === "";
  if (pathname === "/api/v1/inventory") {
    const params = new URLSearchParams(query);
    const allowed = new Set(["kind", "namespace", "name", "scope"]);
    for (const key of params.keys()) {
      if (!allowed.has(key)) return false;
    }
    return true;
  }
  if (pathname === "/api/v1/telemetry/query") {
    const params = new URLSearchParams(query);
    const allowed = new Set(["id", "source", "mode", "start", "end", "step", "time", "environment"]);
    for (const key of params.keys()) {
      if (!allowed.has(key)) return false;
    }
    return Boolean(params.get("id"));
  }
  if (pathname !== "/api/v1/anomalies" && pathname !== "/api/v1/incidents")
    return false;
  const params = new URLSearchParams(query);
  for (const key of params.keys()) {
    if (!LIST_QUERY_KEYS.has(key)) return false;
    if (pathname === "/api/v1/anomalies" && key === "status") return false;
  }
  const status = params.get("status");
  if (status && !INCIDENT_STATUSES.has(status)) return false;
  return true;
}

export function isAllowlistedLiveRequest(path: string, method = "GET"): boolean {
  const { pathname, query } = splitLivePath(path);
  const verb = method.toUpperCase();
  if (verb === "GET")
    return GET_PATHS.some((pattern) => pattern.test(pathname)) && queryAllowed(pathname, query);
  if (verb === "POST")
    return POST_PATHS.some((pattern) => pattern.test(pathname)) && query === "";
  return false;
}
