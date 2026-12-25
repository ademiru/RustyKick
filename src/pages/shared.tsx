import type { ReactNode } from "react";
import { api } from "../api/commands";
import type { Channel, FollowedChannel } from "../api/types";
import { fmtAgo } from "../lib/format";
import { t } from "../lib/i18n";
import { keepOnDisk, useQuery, type Query } from "../lib/query";
import { isObj, isStr } from "../lib/storage";
import { useMe } from "../state/auth";
import { noteFollowed } from "../state/live";
import { Skel } from "../ui/common";
import { Icon } from "../ui/Icon";

export function Page({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return <div className={`page ${wide ? "page-wide" : ""}`}>{children}</div>;
}

// Who you follow barely changes between two starts; who is live does, so old live states are dropped.
keepOnDisk<FollowedChannel[]>(
  "followed:",
  (v): v is FollowedChannel[] => Array.isArray(v) && v.every((f) => isObj(f) && isStr(f.slug) && isStr(f.name)),
  (list, age) => (age < 10 * 60_000 ? list : list.map((f) => ({ ...f, live: null }))),
);

/** Says that a list is the last known one while Kick does not answer. */
export function KeptNotice({ query }: { query: Query<unknown> }) {
  if (!query.error || query.data === undefined || !query.okAt) return null;
  return (
    <div className="kept-notice" role="status">
      <Icon name="clock" size={14} />
      <span>
        {query.error.kind === "rateLimited" ? t("Kick is limiting requests.", "Kick şu an istekleri sınırlıyor.") : t("Kick isn't answering.", "Kick şu an yanıt vermiyor.")}{" "}
        {t(`Showing the last known list (${fmtAgo(new Date(query.okAt).toISOString())}). It updates by itself.`,
          `Son bilinen liste gösteriliyor (${fmtAgo(new Date(query.okAt).toISOString())}). Kendiliğinden güncellenecek.`)}
      </span>
    </div>
  );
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

/** Kick sometimes leaves the answer out of a channel; the followed list then knows it. */
export function useFollowing(channel: Pick<Channel, "slug" | "following"> | null | undefined): boolean {
  const { data } = useFollowed();
  return channel?.following ?? !!data?.some((f) => f.slug === channel?.slug);
}

export function TileSkeletons({ n, box }: { n: number; box?: boolean }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className={`tile tile-skel ${box ? "tile-box" : ""}`}>
          <Skel h={0} className={box ? "thumb thumb-box" : "thumb thumb-video"} r={8} />
          <span className="tile-row">
            {!box && <Skel w={38} h={38} r={19} />}
            <span className="tile-text">
              <Skel w="70%" h={12} />
              <Skel w="45%" h={10} />
            </span>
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
