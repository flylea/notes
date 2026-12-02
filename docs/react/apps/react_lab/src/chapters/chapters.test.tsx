import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WhatIsReactDemo } from "./ch-01";
import { ReactAnatomyDemo } from "./ch-02";
import { FirstAppDemo } from "./ch-03";
import { JsxElementDemo } from "./ch-04";
import { CompositionDemo } from "./ch-05";
import { KeyedListDemo } from "./ch-06";
import { PureRenderDemo } from "./ch-07";
import { EventBubblingDemo } from "./ch-08";
import { StateSnapshotDemo } from "./ch-09";
import { ImmutableUpdatesDemo } from "./ch-10";
import { FormsDemo } from "./ch-11";
import { StateStructureDemo } from "./ch-12";
import { ReducerDemo } from "./ch-13";
import { ContextDemo } from "./ch-14";
import { RefAsPropDemo } from "./ch-15";
import { EffectSyncDemo } from "./ch-16";
import { EffectCleanupDemo } from "./ch-17";
import { CustomHookDemo } from "./ch-18";
import { SuspenseDemo } from "./ch-19";
import { ActionFormDemo } from "./ch-20";
import { TransitionDemo } from "./ch-21";

describe("第一卷示例", () => {
  beforeEach(() => {
    document.title = "React 19 实验台";
  });

  it("01 第一个任务板实例", async () => {
    const user = userEvent.setup();
    render(<WhatIsReactDemo />);
    expect(screen.getByText("剩余 1 项")).toBeInTheDocument();
    await user.type(screen.getByLabelText("新任务"), "补监控");
    await user.click(screen.getByRole("button", { name: "添加" }));
    expect(screen.getByText("补监控")).toBeInTheDocument();
    expect(screen.getByText("剩余 2 项")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "补监控" }));
    expect(screen.getByText("补监控")).toHaveClass("line-through");
    expect(screen.getByText("剩余 1 项")).toBeInTheDocument();
  });

  it("02 运行时版本与包职责", () => {
    render(<ReactAnatomyDemo />);
    expect(screen.getByText("react 19.3.1")).toBeInTheDocument();
    expect(screen.getByText("react-dom")).toBeInTheDocument();
  });

  it("03 输入驱动输出", async () => {
    const user = userEvent.setup();
    render(<FirstAppDemo />);
    const input = screen.getByLabelText("名字");
    await user.clear(input);
    await user.type(input, "林舟");
    expect(screen.getByText("你好，林舟。")).toBeInTheDocument();
  });

  it("04 元素对象与渲染结果", () => {
    render(<JsxElementDemo />);
    expect(screen.getByText("Button")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "保存" })).toBeInTheDocument();
  });

  it("05 children 组合", () => {
    render(<CompositionDemo />);
    expect(screen.getByText("本周目标")).toBeInTheDocument();
    expect(screen.getByText("把任务从 todo 拖到 review。")).toBeInTheDocument();
  });

  it("06 index key 与稳定 key 的状态归属", async () => {
    const user = userEvent.setup();
    render(<KeyedListDemo />);
    const aInputs = screen.getAllByLabelText("A 设计评审 备注");
    const bInputs = screen.getAllByLabelText("B 接口联调 备注");
    await user.type(aInputs[0]!, "A-note");
    await user.type(bInputs[1]!, "B-note");
    await user.click(screen.getByRole("button", { name: "删除第一项" }));

    const next = screen.getAllByLabelText("B 接口联调 备注");
    expect(next[0]).toHaveValue("A-note");
    expect(next[1]).toHaveValue("B-note");
  });

  it("07 派生数据由 render 计算", async () => {
    const user = userEvent.setup();
    render(<PureRenderDemo />);
    await user.click(screen.getByRole("button", { name: "隐藏已完成" }));
    expect(screen.queryByText("梳理角色")).not.toBeInTheDocument();
    expect(screen.getByText("剩余 2")).toBeInTheDocument();
  });

  it("08 捕获与冒泡顺序", async () => {
    const user = userEvent.setup();
    render(<EventBubblingDemo />);
    await user.click(screen.getByRole("button", { name: "点我" }));
    const items = screen.getAllByRole("listitem").map((item) => item.textContent);
    expect(items[0]).toContain("父级捕获");
    expect(items[1]).toContain("子级处理函数");
    expect(items[2]).toContain("父级冒泡");
  });

  it("09 快照与函数式更新", async () => {
    const user = userEvent.setup();
    render(<StateSnapshotDemo />);
    const outputs = screen.getAllByRole("status");
    await user.click(screen.getAllByRole("button", { name: "连续 +3" })[0]!);
    expect(outputs[0]).toHaveTextContent("1");
    await user.click(screen.getAllByRole("button", { name: "连续 +3" })[1]!);
    expect(outputs[1]).toHaveTextContent("4");
  });

  it("10 不可变添加与切换", async () => {
    const user = userEvent.setup();
    render(<ImmutableUpdatesDemo />);
    await user.type(screen.getByLabelText("新任务"), "补监控");
    await user.click(screen.getByRole("button", { name: "添加" }));
    expect(screen.getByText("补监控")).toBeInTheDocument();
    await user.click(screen.getByText("补监控"));
    expect(screen.getByText("补监控")).toHaveClass("line-through");
  });

  it("11 受控与非受控提交", async () => {
    const user = userEvent.setup();
    render(<FormsDemo />);
    await user.type(screen.getByLabelText("Email（受控）"), "you@example.com");
    await user.clear(screen.getByLabelText("Nickname（非受控）"));
    await user.type(screen.getByLabelText("Nickname（非受控）"), "Ada");
    await user.click(screen.getByRole("button", { name: "提交" }));
    expect(screen.getByText("受控 email=you@example.com，非受控 nickname=Ada")).toBeInTheDocument();
  });

  it("12 key 重置局部草稿", async () => {
    const user = userEvent.setup();
    render(<StateStructureDemo />);
    const editor = screen.getByLabelText("正文草稿");
    await user.clear(editor);
    await user.type(editor, "临时草稿");
    await user.click(screen.getByRole("button", { name: "任务模板" }));
    expect(screen.getByLabelText("正文草稿")).toHaveValue("标题、负责人、优先级、验收标准。");
  });

  it("13 reducer 处理动作", async () => {
    const user = userEvent.setup();
    render(<ReducerDemo />);
    await user.type(screen.getByLabelText("任务"), "写测试");
    await user.click(screen.getByRole("button", { name: "添加" }));
    await user.click(screen.getByRole("button", { name: "写测试" }));
    expect(screen.getByRole("button", { name: "写测试" })).toHaveClass("line-through");
  });

  it("14 Context 跨层读取", async () => {
    const user = userEvent.setup();
    render(<ContextDemo />);
    expect(screen.getByText("深层组件读取到 light")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "当前 light，点击切换" }));
    expect(screen.getByText("深层组件读取到 dark")).toBeInTheDocument();
  });

  it("15 ref 聚焦宿主节点", async () => {
    const user = userEvent.setup();
    render(<RefAsPropDemo />);
    await user.click(screen.getByRole("button", { name: "聚焦" }));
    expect(screen.getByLabelText("搜索任务")).toHaveFocus();
  });

  it("16 Effect 同步标题", async () => {
    const user = userEvent.setup();
    render(<EffectSyncDemo />);
    await user.click(screen.getByRole("button", { name: "+1" }));
    await waitFor(() => expect(document.title).toBe("(1) 任务台"));
  });

  it("17 切换频道后重建订阅", async () => {
    const user = userEvent.setup();
    render(<EffectCleanupDemo />);
    await user.click(screen.getByRole("button", { name: "design" }));
    await user.click(screen.getByRole("button", { name: "模拟消息" }));
    expect(screen.getByText("design: 新的评论")).toBeInTheDocument();
  });

  it("18 自定义 Hook 订阅在线状态", async () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    render(<CustomHookDemo />);
    expect(screen.getByText("offline")).toBeInTheDocument();
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
  });

  it("19 Suspense 与错误边界", async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(<SuspenseDemo />);
    expect(await screen.findByText("懒加载评论已到达。")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "触发渲染错误" }));
    expect(screen.getByText(/评论加载失败：评论组件崩了/)).toBeInTheDocument();
    spy.mockRestore();
  });

  it("20 Action 提交与结果", async () => {
    const user = userEvent.setup();
    render(<ActionFormDemo />);
    await user.type(screen.getByLabelText("项目名"), "协作台");
    await user.click(screen.getByRole("button", { name: "保存项目" }));
    expect(await screen.findByText("已保存项目「协作台」")).toBeInTheDocument();
  });

  it("21 延迟筛选与乐观点赞", async () => {
    const user = userEvent.setup();
    render(<TransitionDemo />);
    await user.type(screen.getByLabelText("筛选任务"), "任务 1");
    expect(screen.getByText(/显示 111 项/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "点赞" }));
    expect(screen.getByLabelText("点赞数")).toHaveTextContent("1");
    await waitFor(() => expect(screen.getByLabelText("点赞数")).toHaveTextContent("1"));
  });
});
