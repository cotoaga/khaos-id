// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

import MonadField from "./MonadField";

function stubCanvasContext() {
  const stub = {
    canvas: null as unknown,
    setTransform: vi.fn(),
    fillRect: vi.fn(),
    arc: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillText: vi.fn(),
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 0,
    font: "",
    textAlign: "center",
    textBaseline: "middle",
  };
  return stub;
}

beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = vi.fn(function (
    this: HTMLCanvasElement,
  ) {
    const ctx = stubCanvasContext();
    ctx.canvas = this;
    return ctx as unknown as CanvasRenderingContext2D;
  }) as unknown as typeof HTMLCanvasElement.prototype.getContext;
});

afterEach(() => {
  cleanup();
});

describe("MonadField", () => {
  it("mounts and renders a canvas without crashing", () => {
    const { container } = render(<MonadField />);
    const canvas = container.querySelector("canvas");
    expect(canvas).not.toBeNull();
  });

  it("renders the KHAOS · Id heading and circumpunct glyph", () => {
    const { getByRole, getByText } = render(<MonadField />);
    expect(getByRole("heading", { level: 1 }).textContent).toMatch(/KHAOS/);
    expect(getByText("⊙")).toBeTruthy();
  });

  it("cancels its animation frame on unmount", () => {
    const cancelSpy = vi.spyOn(window, "cancelAnimationFrame");
    const { unmount } = render(<MonadField />);
    unmount();
    expect(cancelSpy).toHaveBeenCalled();
    cancelSpy.mockRestore();
  });

  it("keeps a real link to the section below for keyboard and screen readers", () => {
    const { getByRole } = render(<MonadField />);
    expect(getByRole("link").getAttribute("href")).toBe("#enter");
  });
});

describe("MonadField scroll hint", () => {
  let frame: FrameRequestCallback;
  let now = 0;

  // A falling particle is one bright gold fill per frame, so a newly started
  // one shows as a rise over the frame before.
  function mount() {
    const fills: string[] = [];
    HTMLCanvasElement.prototype.getContext = vi.fn(() => {
      const ctx = stubCanvasContext();
      ctx.fill = vi.fn(() => void fills.push(String(ctx.fillStyle)));
      return ctx;
    }) as unknown as typeof HTMLCanvasElement.prototype.getContext;
    now = 1000;
    render(<MonadField />);
    frame(now);
    const falling = () => {
      const count = fills.filter((f) => f === "rgba(236, 205, 130, 0.9)").length;
      fills.length = 0;
      return count;
    };
    return (seconds: number, hz = 50) => {
      let started = 0;
      let before = falling();
      for (let i = 0; i < seconds * hz; i++) {
        frame((now += 1000 / hz));
        const count = falling();
        started += Math.max(0, count - before);
        before = count;
      }
      return { started, falling: before };
    };
  }

  beforeEach(() => {
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      frame = cb;
      return 1;
    });
    // Height 0 would end every fall at once.
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(800);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([50, 120])("starts at 3 s and grows at 6 s and 9 s, at %i Hz", (hz) => {
    const run = mount();
    expect(run(2.9, hz).started).toBe(0);
    const slow = run(3.1, hz).started;
    const more = run(3, hz).started;
    const most = run(3, hz).started;
    expect(slow).toBeGreaterThanOrEqual(6);
    expect(slow).toBeLessThanOrEqual(10);
    expect(more).toBeGreaterThan(slow);
    expect(more).toBeLessThanOrEqual(28);
    expect(most).toBeGreaterThan(more);
    expect(most).toBeLessThanOrEqual(73);
  });

  it("starts none after the first scroll, and lets the falling ones finish", () => {
    const run = mount();
    expect(run(7).falling).toBeGreaterThan(0);
    window.dispatchEvent(new Event("scroll"));
    expect(run(5)).toMatchObject({ falling: 0 });
    expect(run(10)).toEqual({ started: 0, falling: 0 });
  });

  it("lets nothing fall with reduced motion", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    expect(mount()(12)).toEqual({ started: 0, falling: 0 });
  });
});
