import { t } from "../lib/i18n";
import { expireAll, refetchShown } from "../lib/query";
import { createStore } from "../lib/store";
import { retrySession } from "./auth";
import { ROOMS } from "./chat";
import { revivePlayer } from "./player";
import { remountPage } from "./router";
import { toast } from "./toasts";

export const refreshing = createStore({ busy: false });
/** One turn of the icon: a quick answer must still be seen. */
const SHORTEST = 600;

/**
 * Reads everything on screen from Kick again, however fresh it is: the page, the sidebar and the top
 * bar. A stopped stream, a dropped chat and a session still connecting are taken up; what plays goes on untouched.
 */
export async function refresh() {
  if (refreshing.get().busy) return;
  refreshing.set({ busy: true });
  try {
    expireAll();
    remountPage();
    revivePlayer();
    retrySession();
    for (const room of ROOMS) if (room.chat.get().status === "offline") room.retryChat();
    // The new page has to be there before its requests can be waited for.
    await new Promise((done) => window.setTimeout(done, 50));
    const [ok] = await Promise.all([refetchShown(), new Promise((done) => window.setTimeout(done, SHORTEST))]);
    if (!ok) toast(t("Kick didn't answer everything. The rest is up to date.", "Kick hepsine yanıt vermedi. Gelenler güncellendi."));
  } finally {
    refreshing.set({ busy: false });
  }
}
