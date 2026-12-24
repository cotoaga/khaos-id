// What /khaos shows, and from which level on (COT-385, ratified by Kurt
// 2026-12-22). A tile is not a lock: each service guards itself, and this list
// only decides what is worth showing to whom.

import type { AccountTier } from "@/lib/tier";

export type Level = "visitor" | AccountTier;

const LEVELS: Level[] = ["visitor", "guest", "user", "root"];

interface Service {
  name: string;
  url: string;
  from: Level;
  ownLogin?: boolean;
}

const SERVICES: Service[] = [
  { name: "Gems", url: "https://cotoaga.ai/gems/", from: "visitor" },
  { name: "The Walkthrough", url: "https://cotoaga.ai/walkthrough/", from: "visitor" },
  { name: "Milliways", url: "https://khaos-milliways.cotoaga.ai", from: "visitor" },
  { name: "KHAOS-Map", url: "https://map.cotoaga.ai", from: "visitor" },
  { name: "be-part-of.net", url: "https://be-part-of.net", from: "visitor", ownLogin: true },
  { name: "KHAOS-DAGGER", url: "https://khaos-dagger.com", from: "visitor", ownLogin: true },
  { name: "KHAOS-Mouseion", url: "https://khaos-mouseion.cotoaga.ai", from: "visitor" },
  { name: "KHAOS-Core 🚧", url: "https://khaos-core.com", from: "visitor" },
  { name: "KHAOS-Pluto", url: "https://khaos-pluto.cotoaga.ai", from: "root" },
];

export function servicesFor(level: Level): Service[] {
  return SERVICES.filter((s) => LEVELS.indexOf(s.from) <= LEVELS.indexOf(level));
}
