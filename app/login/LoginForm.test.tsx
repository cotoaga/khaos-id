// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";

const loginAction = vi.fn();
const loginForWarpAction = vi.fn();
vi.mock("@/app/(auth)/actions", () => ({ loginAction, loginForWarpAction }));

const { LoginForm } = await import("@/app/login/LoginForm");
const { PortalWarp } = await import("@/app/login/PortalWarp");

const replace = vi.fn();
let linked = true;
let reduced = false;

// Every WebGL call the warp makes is a no-op; only the link status matters.
const gl = () =>
  new Proxy({}, { get: (_, key) => (key === "getProgramParameter" ? () => linked : () => ({})) });

function stubWebGL(context: () => unknown) {
  HTMLCanvasElement.prototype.getContext = vi.fn(context) as never;
}

beforeEach(() => {
  vi.useFakeTimers();
  linked = true;
  reduced = false;
  stubWebGL(gl);
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
  vi.stubGlobal("location", { replace });
  replace.mockReset();
  loginAction.mockReset();
  loginForWarpAction.mockReset().mockResolvedValue("/khaos");
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("PortalWarp", () => {
  it("goes to the target after 3 seconds", () => {
    render(<PortalWarp target="/khaos" />);
    vi.advanceTimersByTime(2900);
    expect(replace).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(replace).toHaveBeenCalledWith("/khaos");
  });

  it("is skipped by a click or a key, but not by a key still held down", () => {
    render(<PortalWarp target="/khaos" />);
    fireEvent.keyDown(window, { key: "Enter", repeat: true });
    expect(replace).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "a" });
    expect(replace).toHaveBeenCalledTimes(1);
    fireEvent.click(document.body);
    expect(replace).toHaveBeenCalledTimes(2);
  });

  it("goes straight on without WebGL, and on a shader error", () => {
    linked = false;
    render(<PortalWarp target="/a" />);
    expect(replace).toHaveBeenLastCalledWith("/a");
    stubWebGL(() => null);
    render(<PortalWarp target="/b" />);
    expect(replace).toHaveBeenLastCalledWith("/b");
  });
});

describe("LoginForm", () => {
  const submit = async () => {
    const { container } = render(<LoginForm>{null}</LoginForm>);
    await act(async () => void fireEvent.submit(container.querySelector("form")!));
    return container;
  };

  it("plays the warp once the server has signed the person in", async () => {
    expect((await submit()).querySelector("canvas")).not.toBeNull();
    expect(loginAction).not.toHaveBeenCalled();
  });

  it("stays a plain form with reduced motion, and without WebGL", async () => {
    reduced = true;
    expect((await submit()).querySelector("canvas")).toBeNull();
    reduced = false;
    stubWebGL(() => null);
    await submit();
    expect(loginAction).toHaveBeenCalledTimes(2);
    expect(loginForWarpAction).not.toHaveBeenCalled();
  });
});
