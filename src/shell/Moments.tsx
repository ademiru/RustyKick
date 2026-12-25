import { fmtAgo, fmtClock } from "../lib/format";
import { language, t } from "../lib/i18n";
import { useMoments, type Moment } from "../state/moments";
import { momentPosition, playMoment, usePlayer } from "../state/player";
import { IconButton, useNow } from "../ui/common";
import { Icon } from "../ui/Icon";
import { Popover } from "../ui/Popover";
import { closePanel } from "./panels";

const times = (factor: number) => {
  const n = factor < 10 ? Math.round(factor * 10) / 10 : Math.round(factor);
  return language === "tr" ? `${String(n).replace(".", ",")} kat` : `${n}×`;
};

function Row({ moment, start, now, best }: { moment: Moment; start: number; now: number; best: number }) {
  const here = momentPosition(moment.at) !== null;
  return (
    <li>
      <button type="button" onClick={() => { closePanel(); playMoment(moment.at); }}
        data-tip={here ? undefined : t("Opens the recording at this moment", "Yayının kaydını bu andan açar")}>
        <span className="moment-bar" aria-hidden="true"><i style={{ height: `${Math.max(12, (moment.count / best) * 100)}%` }} /></span>
        <span className="moment-text">
          <strong>{moment.image && <img src={moment.image} alt="" />}{moment.word ?? t("Chat sped up", "Sohbet hızlandı")}</strong>
          <span className="tnum">{fmtClock(Math.max(0, moment.at - start) / 1000)} · {fmtAgo(new Date(moment.at).toISOString(), now)}</span>
        </span>
        <b className="tnum">{times(moment.factor)}</b>
      </button>
    </li>
  );
}

/** Where chat burst, newest first. */
export function MomentsPanel({ anchor }: { anchor: DOMRect }) {
  const list = useMoments();
  const now = useNow(30_000);
  const source = usePlayer((s) => s.source);
  const start = source?.kind === "live" ? Date.parse(source.live.startedAt) : source?.kind === "vod" ? Date.parse(source.vod.startedAt) : 0;
  const best = Math.max(1, ...list.map((m) => m.count));
  return (
    <Popover anchor={anchor} onClose={closePanel} className="player-panel moments" align="center" maxHeight={Math.min(520, Math.max(320, anchor.top - 18))} label={t("Highlights", "Öne çıkan anlar")}>
      <header className="panel-head">
        <h2>{t("Highlights", "Öne çıkan anlar")}</h2>
        <IconButton variant="glyph" icon="close" tip={t("Close", "Kapat")} tipKey="Esc" onClick={closePanel} />
      </header>
      {list.length ? (
        <ul className="moment-list">
          {[...list].reverse().map((m) => <Row key={m.at} moment={m} start={start} now={now} best={best} />)}
        </ul>
      ) : (
        <div className="moments-empty">
          <Icon name="star" size={22} />
          <p>{source?.kind === "live"
            ? t("When chat suddenly speeds up, that moment lands here. Click it to watch it again.", "Sohbet birden hızlanınca o an buraya düşer. Tıklayıp yeniden izle.")
            : t("Moments are collected while you watch live, so this recording has none.", "Anlar canlı izlerken toplanır; bu kayıtta yok.")}</p>
        </div>
      )}
    </Popover>
  );
}
