import { Fragment, useEffect, useRef } from "react";
import { t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { closeWhatsNew, whatsNew, type Notes } from "../state/whatsNew";
import { Button } from "../ui/common";
import { Icon } from "../ui/Icon";

function Dialog({ notes }: { notes: Notes[] }) {
  const el = useRef<HTMLDialogElement>(null);
  useEffect(() => el.current!.showModal(), []);
  return (
    <dialog
      ref={el}
      className="whats-new"
      aria-labelledby="whats-new-title"
      onClose={closeWhatsNew}
      onClick={(e) => { if (e.target === e.currentTarget) el.current!.close(); }}
      // Space and the letters belong to the player otherwise.
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div>
        <header>
          <h2 id="whats-new-title">{t("What's new", "Yenilikler")}</h2>
        </header>
        <div className="whats-new-body">
          {notes.map((n) => (
            <Fragment key={n.version}>
              <h3 className="tnum">KickFlex {n.version}</h3>
              <ul>
                {n.items.map((item) => (
                  <li key={item.title}>
                    <Icon name={item.icon} size={18} />
                    <div><strong>{item.title}</strong><p>{item.text}</p></div>
                  </li>
                ))}
              </ul>
            </Fragment>
          ))}
        </div>
        <footer><Button variant="primary" autoFocus onClick={() => el.current!.close()}>{t("Got it", "Tamam")}</Button></footer>
      </div>
    </dialog>
  );
}

/** After an update, once: what it changed. Settings can bring it back. */
export function WhatsNewHost() {
  const notes = useStore(whatsNew, (s) => s.open);
  return notes.length ? <Dialog notes={notes} /> : null;
}
