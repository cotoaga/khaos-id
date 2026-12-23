import { describe, expect, it } from "vitest";
import { servicesFor } from "@/lib/services";

const names = (level: Parameters<typeof servicesFor>[0]) => servicesFor(level).map((s) => s.name);
const PUBLIC = ["Gems", "The Walkthrough", "Milliways", "KHAOS-Map", "be-part-of.net", "DAGGER"];

describe("servicesFor", () => {
  it("follows the ratified table", () => {
    expect(names("visitor")).toEqual(PUBLIC);
    expect(names("guest")).toEqual([...PUBLIC, "Mouseion"]);
    expect(names("user")).toEqual([...PUBLIC, "Mouseion"]);
    expect(names("root")).toEqual([...PUBLIC, "Mouseion", "KHAOS-Pluto"]);
  });

  it("marks the two services with their own login", () => {
    const own = servicesFor("root").filter((s) => s.ownLogin);
    expect(own.map((s) => s.name)).toEqual(["be-part-of.net", "DAGGER"]);
  });
});
