import type { ReactNode } from "react";
import { api } from "../api/commands";
import type { FollowedChannel } from "../api/types";
import { useQuery, type Query } from "../lib/query";
import { useMe } from "../state/auth";
import { noteFollowed } from "../state/live";
import { Skel } from "../ui/common";

export function Page({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return <div className={`page ${wide ? "page-wide" : ""}`}>{children}</div>;
}

/** Followed channels for the signed-in user; disabled (no data, not loading) when signed out. */
export function useFollowed(): Query<FollowedChannel[]> {
  const me = useMe();
  return useQuery(
    me ? `followed:${me.id}` : null,
    () =>
      api.followedList().then((list) => {
        noteFollowed(list);
        return list;
      }),
    60_000,
  );
}

export function TileSkeletons({ n, box }: { n: number; box?: boolean }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className={`tile tile-skel ${box ? "tile-box" : ""}`}>
          <Skel h={0} className={box ? "thumb thumb-box" : "thumb thumb-video"} r={8} />
          <span className="tile-text">
            <Skel w="70%" h={10} />
            <Skel w="45%" h={9} />
          </span>
        </div>
      ))}
    </>
  );
}

export function RowSkeletons({ n, cols }: { n: number; cols: number }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="track" data-tall="">
          {Array.from({ length: cols }, (_, c) => (
            <Skel key={c} w={c === 1 ? `${55 + ((i * 17) % 35)}%` : c === 0 ? 12 : 40} h={10} />
          ))}
        </div>
      ))}
    </>
  );
}
