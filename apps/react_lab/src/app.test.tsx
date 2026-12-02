import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { App } from "./app";

describe("App", () => {
  it("列出第一卷章节并切换内容", async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByRole("heading", { name: "通关实验台" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /09.*state 快照/ }));

    expect(screen.getByRole("heading", { name: "state 快照" })).toBeInTheDocument();
  });
});
