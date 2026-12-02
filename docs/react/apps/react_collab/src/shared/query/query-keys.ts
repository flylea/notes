export type TaskFilter = {
  status?: string;
  assignee?: string;
};

export const organizationKeys = {
  all: ["organizations"] as const,
  detail: (organizationSlug: string) =>
    [...organizationKeys.all, organizationSlug] as const,
  members: (organizationSlug: string) =>
    [...organizationKeys.detail(organizationSlug), "members"] as const,
};

export const projectKeys = {
  all: ["projects"] as const,
  scope: (organizationSlug: string) =>
    [...projectKeys.all, organizationSlug] as const,
  list: (organizationSlug: string) =>
    [...projectKeys.scope(organizationSlug), "list"] as const,
  detail: (organizationSlug: string, projectId: string) =>
    [...projectKeys.scope(organizationSlug), projectId] as const,
};

export const taskKeys = {
  all: ["tasks"] as const,
  scope: (organizationSlug: string, projectId: string) =>
    [...taskKeys.all, organizationSlug, projectId] as const,
  list: (organizationSlug: string, projectId: string, filter: TaskFilter) =>
    [
      ...taskKeys.scope(organizationSlug, projectId),
      "list",
      filter.status ?? "all",
      filter.assignee ?? "all",
    ] as const,
  detail: (organizationSlug: string, projectId: string, taskId: string) =>
    [...taskKeys.scope(organizationSlug, projectId), taskId] as const,
};
