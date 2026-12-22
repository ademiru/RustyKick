import { t } from "../lib/i18n";
import { change, startCarry, togglePanel } from "../state/deck";
import { step, type PanelId, type Side } from "../state/deckLayout";
import { prefs } from "../state/prefs";
import { IconButton } from "../ui/common";
import { openMenu } from "../ui/Menu";

const MOVES: [Side, string][] = [
  ["left", t("Move left", "Sola taşı")],
  ["right", t("Move right", "Sağa taşı")],
  ["top", t("Move up", "Yukarı taşı")],
  ["bottom", t("Move down", "Aşağı taşı")],
];

/** Drag to move the panel; a click offers the same moves for the keyboard. */
export function PanelGrip({ id, name }: { id: PanelId; name: string }) {
  return (
    <IconButton variant="glyph" icon="grip" className="panel-grip" aria-haspopup="menu"
      tip={t(`Drag to move ${name} · Click for options`, `${name}: sürükleyerek taşı · Seçenekler için tıkla`)}
      onPointerDown={(e) => startCarry(e, id)}
      onClick={(e) => openMenu(e.currentTarget, [
        ...MOVES.map(([side, label]) => ({ label, disabled: !step(prefs.get().deck, id, side), onSelect: () => change((d) => step(d, id, side)) })),
        ...(id === "chat" ? [] : [{ sep: true as const }, { label: t("Close panel", "Paneli kapat"), icon: "x" as const, onSelect: () => togglePanel(id) }]),
      ])} />
  );
}

