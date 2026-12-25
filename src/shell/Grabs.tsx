import { fmtClock } from "../lib/format";
import { t } from "../lib/i18n";
import { clearFinished, pauseGrab, reveal, stopGrab, useGrabs } from "../state/grabs";
import { IconButton } from "../ui/common";
import { Icon } from "../ui/Icon";
import { Popover } from "../ui/Popover";
import { closePanel } from "./panels";

const size = (b: number) =>
  b >= 1e9 ? `${(b / 1e9).toFixed(2).replace(".", t(".", ","))} GB` : `${Math.round(b / 1e6)} MB`;

export function Grabs({ anchor }: { anchor: DOMRect }) {
  const list = useGrabs();
  const finished = list.some((g) => g.state === "done" || g.state === "failed");
  return (
    <Popover anchor={anchor} onClose={closePanel} className="grabs" label={t("Recordings and downloads", "Kayıtlar ve indirmeler")}>
      <header className="panel-head">
        <h2>{t("Recordings and downloads", "Kayıtlar ve indirmeler")}</h2>
        {finished && (
          <button type="button" className="link" onClick={clearFinished}>
            {t("Clear finished", "Bitenleri kaldır")}
          </button>
        )}
      </header>
      <div className="grab-list">
        {list.length === 0 && (
          <div className="panel-empty">
            <Icon name="download" size={22} />
            <p>{t("Recordings, broadcasts and clips you save appear here.", "Kaydettiğin yayınlar, kayıtlar ve klipler burada görünür.")}</p>
          </div>
        )}
        {list.map((g) => {
          const active = g.state === "running" || g.state === "paused";
          const status =
            g.state === "failed"
              ? t("Save failed", "Kaydedilemedi")
              : `${g.state === "paused" ? t("Paused · ", "Duraklatıldı · ") : ""}${fmtClock(g.seconds)}${g.total && active ? ` / ${fmtClock(g.total)}` : ""} · ${size(g.bytes)}`;
          return (
            <div key={g.id} className="grab">
              <div className="field-text">
                <span className="grab-title">{g.title || g.slug}</span>
                <span className="field-hint tnum">
                  {g.slug} · {status}
                </span>
                {active && g.total && <span className="grab-bar" style={{ ["--p" as string]: String(Math.min(1, g.seconds / g.total)) }} />}
              </div>
              {active && (
                <>
                  <IconButton
                    variant="glyph"
                    icon={g.state === "paused" ? "play" : "pause"}
                    tip={g.state === "paused" ? t("Resume", "Sürdür") : t("Pause", "Duraklat")}
                    onClick={() => pauseGrab(g.id, g.state !== "paused")}
                  />
                  <IconButton variant="glyph" icon="stop" tip={t("Stop", "Bitir")} onClick={() => stopGrab(g.id)} />
                </>
              )}
              {g.state === "done" && g.path && (
                <IconButton variant="glyph" icon="folder" tip={t("Show in folder", "Klasörde göster")} onClick={() => reveal(g.path!)} />
              )}
            </div>
          );
        })}
      </div>
    </Popover>
  );
}
