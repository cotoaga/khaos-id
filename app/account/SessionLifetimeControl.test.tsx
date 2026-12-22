// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const save = vi.fn();
vi.mock("@/app/(auth)/actions", () => ({ updateSessionLifetimePrefAction: save }));

const { SessionLifetimeControl } = await import("./SessionLifetimeControl");

const menu = () => screen.getByRole<HTMLSelectElement>("combobox");
const choose = (value: string) => fireEvent.change(menu(), { target: { value } });

beforeEach(() => {
  save.mockReset();
});
afterEach(cleanup);

describe("SessionLifetimeControl", () => {
  it("shows the new value after saving, and after saving again", async () => {
    save.mockImplementation(async (_prev, form: FormData) => ({ ok: true, saved: form.get("pref") }));
    render(<SessionLifetimeControl current="7d" />);
    expect(menu().value).toBe("7d");

    for (const value of ["1h", "1d"]) {
      choose(value);
      await vi.waitFor(() => expect(menu().disabled).toBe(true));
      await vi.waitFor(() => expect(menu().disabled).toBe(false));
      await screen.findByText("Saved.");
      expect(menu().value).toBe(value);
    }
    expect(screen.getByText(/from your next login/)).toBeTruthy();
  });

  it("goes back to the stored value when saving fails", async () => {
    save.mockResolvedValue({ ok: false, error: "nope" });
    render(<SessionLifetimeControl current="7d" />);
    choose("1h");
    await screen.findByText("nope");
    expect(menu().value).toBe("7d");
  });
});
