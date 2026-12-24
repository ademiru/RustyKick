import type { Challenge } from "../api/types";
import { t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { chestKey } from "../state/chestHistory";
import { openByHand, opening } from "../state/chests";
import { Button } from "../ui/common";

/** Opens a full chest wherever it is offered; the prize then shows in the corner. */
export function OpenChest({ chest, viewer, label = t("Open", "Aç") }: { chest: Challenge; viewer: number; label?: string }) {
  const busy = useStore(opening, (s) => s.keys.has(`${viewer}:${chestKey(chest)}`));
  return (
    <Button variant="primary" icon="gift" className="open-chest" disabled={busy} aria-label={`${chest.name}: ${label}`}
      onClick={() => void openByHand(chest, viewer)}>{busy ? t("Opening", "Açılıyor") : label}</Button>
  );
}
