import type { Route } from "./router";

export type TabSnapshot = { version: string; routes: Route[]; active: number };

function validRoute(route: unknown): route is Route {
  if (!route || typeof route !== "object" || !("name" in route)) return false;
  switch (route.name) {
    case "category": case "channel":
      return "slug" in route && typeof route.slug === "string" && /^[a-zA-Z0-9_-]+$/.test(route.slug);
    case "search": return !("q" in route) || typeof route.q === "string";
    case "home": case "recent": case "following": case "categories": case "clips": case "rewards": case "multi": return true;
    default: return false;
  }
}

/** Consume only the target version's handoff. Normal launches still open Home. */
export function readHandoff(data: unknown, version: string, limit: number): TabSnapshot | null {
  if (!data || typeof data !== "object" || !("version" in data) || data.version !== version ||
      !("routes" in data) || !Array.isArray(data.routes) || !data.routes.length || data.routes.length > limit ||
      !("active" in data) || typeof data.active !== "number" || !Number.isInteger(data.active) ||
      data.active < 0 || data.active >= data.routes.length || !data.routes.every(validRoute)) return null;
  return { version, routes: data.routes, active: data.active };
}
