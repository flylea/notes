import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RouterProvider, createMemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { routes } from "./app/router";

describe("App", () => {
  it("点击任务后推进状态", async () => {
    const user = userEvent.setup();
    const router = createMemoryRouter(routes, {
      initialEntries: ["/orgs/xiamen/projects/atlas/board"],
    });
    render(<RouterProvider router={router} />);

    const taskButton = await screen.findByRole("button", {
      name: "梳理项目角色",
    });
    await user.click(taskButton);

    expect(screen.getByText("review").parentElement).toContainElement(
      screen.getByRole("button", { name: "梳理项目角色" }),
    );
  });
});
