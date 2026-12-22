// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Sky } from "./Sky";

const lose = vi.fn();
const draw = vi.fn();
const viewport = vi.fn();
const azim = vi.fn();
let linked = true;
let webgl = true;
let reduced = false;
let frames = new Map<number, FrameRequestCallback>();
let id = 0;
let now = 0;

// Every call succeeds; only what the tests read is recorded.
const gl = new Proxy(
  {},
  {
    get: (_, name: string) =>
      ({
        drawArrays: draw,
        viewport,
        getExtension: () => ({ loseContext: lose }),
        getProgramParameter: () => linked,
        getUniformLocation: (_p: unknown, uniform: string) => uniform,
        uniform1f: (uniform: string, value: number) => uniform === "u_azim" && azim(value),
        createShader: () => ({}),
        createProgram: () => ({}),
      })[name] ?? (/^[A-Z_]+$/.test(name) ? 0 : () => ({})),
  },
);

function step(gap: number) {
  now += gap;
  const due = [...frames.values()];
  frames.clear();
  due.forEach((frame) => frame(now));
}

beforeEach(() => {
  linked = webgl = true;
  reduced = false;
  now = 0;
  frames = new Map();
  [lose, draw, viewport, azim].forEach((mock) => mock.mockClear());
  HTMLCanvasElement.prototype.getContext = vi.fn(() => (webgl ? gl : null)) as never;
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => (frames.set(++id, frame), id));
  vi.stubGlobal("cancelAnimationFrame", (handle: number) => frames.delete(handle));
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const canvas = () => document.querySelector("canvas");

describe("the sky", () => {
  it("is nothing but an empty, hidden box without JavaScript", () => {
    expect(renderToStaticMarkup(<Sky />)).toBe(
      '<div aria-hidden="true" class="pointer-events-none fixed inset-0"></div>',
    );
  });

  it.each(["no WebGL", "a shader that does not link"])("leaves the plain page with %s", (why) => {
    webgl = why !== "no WebGL";
    linked = false;
    render(<Sky />);
    expect(canvas()).toBeNull();
    expect(frames.size).toBe(0);
  });

  it("draws at most 30 pictures a second, and none in a hidden tab", () => {
    render(<Sky />);
    for (let i = 0; i < 60; i++) step(1000 / 60);
    expect(draw.mock.calls.length).toBeLessThanOrEqual(30);
    const before = draw.mock.calls.length;
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    step(100);
    expect(draw.mock.calls.length).toBe(before);
    hidden.mockRestore();
  });

  it("holds one still picture under reduced motion, even on a slow machine", () => {
    reduced = true;
    render(<Sky />);
    for (let i = 0; i < 20; i++) step(100);
    expect(draw).toHaveBeenCalledTimes(1);
  });

  it("lowers the resolution when the machine is too slow", () => {
    render(<Sky />);
    const width = () => viewport.mock.lastCall![2] as number;
    const full = width();
    for (let i = 0; i < 12; i++) step(80);
    expect(width()).toBeLessThan(full);
  });

  it("turns on a mouse drag, not on a swipe", () => {
    reduced = true;
    render(<Sky />);
    const drag = (pointerType: string) => {
      const at = (type: string, x: number) => {
        const event = new MouseEvent(type, { clientX: x, button: 0, bubbles: true });
        Object.defineProperty(event, "pointerType", { value: pointerType });
        document.body.dispatchEvent(event);
      };
      at("pointerdown", 0);
      at("pointermove", 100);
      at("pointerup", 100);
      step(40);
      return azim.mock.lastCall![0] as number;
    };
    expect(drag("touch")).toBeCloseTo(-0.2);
    expect(drag("mouse")).toBeCloseTo(0.4);
  });

  it("goes away when the context is lost", () => {
    render(<Sky />);
    canvas()!.dispatchEvent(new Event("webglcontextlost"));
    expect(canvas()).toBeNull();
    expect(frames.size).toBe(0);
  });

  it("gives up its frame, its listeners and its context on leaving", () => {
    const removed = vi.spyOn(window, "removeEventListener");
    const { unmount } = render(<Sky />);
    unmount();
    expect(frames.size).toBe(0);
    expect(lose).toHaveBeenCalledTimes(1);
    expect(removed.mock.calls.map(([type]) => type)).toEqual(
      expect.arrayContaining(["resize", "pointerdown", "pointermove", "pointerup", "pointercancel"]),
    );
    removed.mockRestore();
  });
});
