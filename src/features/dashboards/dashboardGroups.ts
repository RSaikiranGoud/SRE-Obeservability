import type { Dashboard } from "../../types";

export const dashboardWorkspaces = [
  {
    id: "technology",
    name: "Technology Workspace",
    groups: [
      {
        id: "budget-monitoring",
        name: "Budget Monitoring",
        description: "Technology budgets and spend.",
      },
      {
        id: "project-governance",
        name: "Project Governance",
        description: "Delivery milestones and project oversight.",
      },
      {
        id: "roadmap-planning",
        name: "Roadmap & Planning",
        description: "Technology roadmaps and capacity planning.",
      },
      {
        id: "vendor-management",
        name: "Vendor Management",
        description: "Supplier performance and commitments.",
      },
      {
        id: "it-inventory",
        name: "IT Inventory (CMDB)",
        description: "Systems, environments and inventory.",
      },
      {
        id: "it-asset-management",
        name: "IT Asset Management",
        description: "Asset availability and lifecycle.",
      },
      {
        id: "cab-approvals",
        name: "CAB Approvals",
        description: "Change reviews and approval visibility.",
      },
      {
        id: "it-audit",
        name: "IT Audit & Compliance",
        description: "Audit evidence and control monitoring.",
      },
      {
        id: "system-metrics",
        name: "System Metrics",
        description: "Kubernetes, infrastructure and database telemetry.",
      },
    ],
  },
  {
    id: "operations",
    name: "Operations Workspace",
    groups: [
      {
        id: "service-operations",
        name: "Service Operations",
        description: "Application performance and API availability.",
      },
      {
        id: "operational-reporting",
        name: "Operational Reporting",
        description: "Team reporting and service delivery.",
      },
    ],
  },
  {
    id: "business",
    name: "Business Workspace",
    groups: [
      {
        id: "business-performance",
        name: "Business Performance",
        description: "Business KPIs and performance reporting.",
      },
      {
        id: "business-planning",
        name: "Business Planning",
        description: "Planning and management reporting.",
      },
    ],
  },
];

export const dashboardGroups = dashboardWorkspaces.flatMap((workspace) =>
  workspace.groups.map((group) => ({ ...group, workspace })),
);

export const technologyTeams = [
  "IT Heads",
  "SAP",
  "Infra & Security",
  "Non SAP",
  "IT Operations",
  "IT Users",
] as const;
export type TechnologyTeam = (typeof technologyTeams)[number];
const bundledTeams: Record<string, TechnologyTeam> = {
  "dash-1": "IT Operations",
  "dash-2": "IT Heads",
  "dash-3": "Infra & Security",
  "dash-4": "Infra & Security",
  "dash-5": "Non SAP",
  "dash-6": "Non SAP",
  "dash-7": "SAP",
  "dash-8": "Non SAP",
  "dash-9": "IT Operations",
  "dash-10": "Infra & Security",
  "dash-11": "Infra & Security",
  "dash-24": "IT Operations",
};

export function dashboardTechnologyTeam(dashboard: Dashboard) {
  return dashboard.technologyTeam === undefined
    ? bundledTeams[dashboard.id]
    : dashboard.technologyTeam;
}

const bundledGroups: Record<string, string> = {
  "dash-1": "system-metrics",
  "dash-2": "roadmap-planning",
  "dash-3": "system-metrics",
  "dash-4": "system-metrics",
  "dash-5": "system-metrics",
  "dash-6": "system-metrics",
  "dash-7": "system-metrics",
  "dash-8": "system-metrics",
  "dash-9": "system-metrics",
  "dash-10": "system-metrics",
  "dash-11": "system-metrics",
  "dash-24": "system-metrics",
  "dash-12": "service-operations",
  "dash-13": "service-operations",
  "dash-14": "business-performance",
};

export function dashboardGroup(dashboard: Dashboard) {
  const groupId =
    dashboard.groupId === undefined
      ? bundledGroups[dashboard.id]
      : dashboard.groupId;
  return dashboardGroups.find((group) => group.id === groupId);
}

export function groupPath(groupId: string) {
  const group = dashboardGroups.find((item) => item.id === groupId);
  return group
    ? `/dashboards?workspace=${group.workspace.id}&group=${group.id}`
    : "/dashboards?view=user";
}
