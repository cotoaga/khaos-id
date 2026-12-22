// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Sigil } from "./Sigil";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mount(reduced: boolean) {
  const clear = vi.fn();
  const colours: string[] = [];
  const c = new Proxy({} as Record<string, unknown>, {
    get: (_, name: string) => (name === "clearRect" ? clear : () => {}),
    set: (_, name: string, value) => {
      if (name.endsWith("Style")) colours.push(value);
      return true;
    },
  });
  HTMLCanvasElement.prototype.getContext = vi.fn(() => c) as never;
  let frame: FrameRequestCallback = () => {};
  const cancel = vi.fn();
  vi.stubGlobal("requestAnimationFrame", (next: FrameRequestCallback) => ((frame = next), 7));
  vi.stubGlobal("cancelAnimationFrame", cancel);
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
  const view = render(<Sigil />);
  return { ...view, clear, colours, cancel, step: (ts: number) => frame(ts) };
}

describe("the sigil", () => {
  it("turns, in black, white and grey only", () => {
    const { step, clear, colours } = mount(false);
    step(1000);
    step(2000);
    expect(clear).toHaveBeenCalledTimes(2);
    for (const colour of colours) {
      const [r, g, b] = colour.match(/[\d.]+/g)!.map(Number);
      expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(1);
    }
  });

  it("stands still under reduced motion", () => {
    const { step, clear } = mount(true);
    [1000, 2000, 3000].forEach(step);
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it("is decoration, and stops on leaving", () => {
    const { container, unmount, cancel } = mount(false);
    expect(container.querySelector("canvas")!.getAttribute("aria-hidden")).toBe("true");
    unmount();
    expect(cancel).toHaveBeenCalledWith(7);
  });
});
