type Tiles = Record<string, { phase: string } | undefined>;

const plays = (tiles: Tiles, slug: string | null) => {
  const phase = slug ? tiles[slug]?.phase : undefined;
  return phase === "playing" || phase === "waiting";
};

/**
 * The stream whose watch time Kick is told about, always one that really plays.
 * The chosen one keeps it whatever has the sound or the chat. While that one is off the air the main
 * stream, then any other, stands in, so no time is lost; it takes over again as soon as it plays.
 */
export function earnerOf(s: { list: { slug: string }[]; main: string | null; xp: string | null; tiles: Tiles }): string | null {
  const chosen = s.list.some((c) => c.slug === s.xp) ? s.xp : null;
  // Still starting: wait for it rather than report another stream for a second.
  const first = chosen ?? s.main;
  if (first && s.tiles[first]?.phase === "loading") return null;
  return [chosen, s.main, ...s.list.map((c) => c.slug)].find((slug) => plays(s.tiles, slug)) ?? null;
}
