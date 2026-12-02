import {
  Navigate,
  createBrowserRouter,
  type RouteObject,
} from "react-router";
import { NotFoundPage } from "./not-found-page";
import { RootLayout } from "./root-layout";
import { RouteErrorPage } from "./route-error-page";
import { OrganizationHomePage } from "../features/organizations/organization-home-page";
import { OrganizationLayout } from "../features/organizations/organization-layout";
import { OrganizationMembersPage } from "../features/organizations/organization-members-page";
import { ProjectBoardPage } from "../features/projects/project-board-page";
import { ProjectLayout } from "../features/projects/project-layout";
import { ProjectListPage } from "../features/projects/project-list-page";
import { TaskDetailPage } from "../features/tasks/task-detail-page";

export const routes: RouteObject[] = [
  {
    path: "/",
    Component: RootLayout,
    errorElement: <RouteErrorPage />,
    children: [
      {
        index: true,
        element: <Navigate to="/orgs/xiamen/projects/atlas/board" replace />,
      },
      {
        path: "orgs/:orgSlug",
        Component: OrganizationLayout,
        children: [
          { index: true, Component: OrganizationHomePage },
          { path: "projects", Component: ProjectListPage },
          {
            path: "projects/:projectId",
            Component: ProjectLayout,
            children: [
              { index: true, element: <Navigate to="board" replace /> },
              { path: "board", Component: ProjectBoardPage },
              { path: "tasks/:taskId", Component: TaskDetailPage },
            ],
          },
          { path: "settings/members", Component: OrganizationMembersPage },
        ],
      },
      { path: "*", Component: NotFoundPage },
    ],
  },
];

export const router = createBrowserRouter(routes);
