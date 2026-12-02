export type TaskStatus = "todo" | "in_progress" | "review" | "done";

export type Organization = {
  slug: string;
  name: string;
  plan: string;
};

export type Project = {
  id: string;
  organizationSlug: string;
  name: string;
  summary: string;
  status: "active" | "archived";
};

export type Task = {
  id: string;
  projectId: string;
  title: string;
  status: TaskStatus;
  assignee: string;
  version: number;
};

export type Member = {
  id: string;
  name: string;
  role: "owner" | "admin" | "member";
  projectRole: "manager" | "editor" | "viewer";
};

export const organization: Organization = {
  slug: "xiamen",
  name: "厦门产品组",
  plan: "Team",
};

export const projects: Project[] = [
  {
    id: "atlas",
    organizationSlug: organization.slug,
    name: "Atlas 协作台",
    summary: "把需求、任务和发布节奏放在同一个视图里。",
    status: "active",
  },
  {
    id: "harbor",
    organizationSlug: organization.slug,
    name: "Harbor 客户端",
    summary: "桌面端应用的导航、通知和离线体验。",
    status: "active",
  },
];

export const tasks: Task[] = [
  {
    id: "t-1",
    projectId: "atlas",
    title: "梳理项目角色",
    status: "todo",
    assignee: "林夏",
    version: 1,
  },
  {
    id: "t-2",
    projectId: "atlas",
    title: "补全任务看板",
    status: "in_progress",
    assignee: "周宁",
    version: 3,
  },
  {
    id: "t-3",
    projectId: "atlas",
    title: "验证 RLS 策略",
    status: "review",
    assignee: "林夏",
    version: 2,
  },
  {
    id: "t-4",
    projectId: "atlas",
    title: "整理发布检查单",
    status: "done",
    assignee: "陈屿",
    version: 1,
  },
];

export const members: Member[] = [
  { id: "m-1", name: "林夏", role: "owner", projectRole: "manager" },
  { id: "m-2", name: "周宁", role: "admin", projectRole: "editor" },
  { id: "m-3", name: "陈屿", role: "member", projectRole: "viewer" },
];

export const taskStatuses: TaskStatus[] = ["todo", "in_progress", "review", "done"];

export const taskStatusLabels: Record<TaskStatus, string> = {
  todo: "待办",
  in_progress: "进行中",
  review: "待验收",
  done: "已完成",
};

export const findProject = (projectId: string) =>
  projects.find((project) => project.id === projectId);

export const findTask = (taskId: string) => tasks.find((task) => task.id === taskId);
