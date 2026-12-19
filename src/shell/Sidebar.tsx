import { locale, t } from "../lib/i18n";
import { useStore } from "../lib/store";
import { auth, signIn, signOut, useMe } from "../state/auth";
import { library, type ChannelRef } from "../state/library";
import { liveStatus } from "../state/live";
import { prefs, type PinSort } from "../state/prefs";
import { navigate, useRoute, type Route } from "../state/router";
import { kickUrl, openExternal } from "../state/actions";
import { channelContext } from "../ui/cards";
import { Avatar, IconButton, LiveDot } from "../ui/common";
import { Icon, type IconName } from "../ui/Icon";
import { openMenu } from "../ui/Menu";

function NavItem({ icon, label, to, active }: { icon: IconName; label: string; to: Route; active: boolean }) {
  return (
    <button
      type="button"
      className="nav-item"
      data-active={active ? "" : undefined}
      aria-current={active ? "page" : undefined}
      onClick={() => navigate(to)}
    >
      <Icon name={icon} size={14} />
      <span>{label}</span>
    </button>
  );
}

const SORT_LABEL: Record<PinSort, string> = {
  added: t("Date added", "Eklenme sırası"),
  live: t("Live first", "Canlılar önce"),
  name: t("By name", "Ada göre"),
};

function Pinned({ activeSlug }: { activeSlug: string | null }) {
  const pinned = useStore(library, (s) => s.pinned);
  const live = useStore(liveStatus, (s) => s.map);
  const sort = useStore(prefs, (s) => s.pinSort);
  const open = useStore(prefs, (s) => s.pinsOpen);

  const list: ChannelRef[] =
    sort === "added"
      ? pinned
      : [...pinned].sort((a, b) => {
          if (sort === "live") {
            const d = Number(!!live[b.slug]?.live) - Number(!!live[a.slug]?.live);
            if (d) return d;
          }
          return a.name.localeCompare(b.name, locale);
        });

  return (
    <div className="pins">
      <div className="side-label side-label-row">
        <button
          type="button"
          className="side-toggle"
          aria-expanded={open}
          onClick={() => prefs.set({ pinsOpen: !open })}
        >
          <span>{t("Pinned", "Sabitlenenler")}</span>
          <Icon name="chevronDown" size={12} className={open ? "" : "rot-90"} />
        </button>
        <IconButton
          variant="glyph"
          icon="sort"
          className="ibtn-xs"
          tip={t("Sort", "Sırala")}
          tipSide="right"
          onClick={(e) =>
            openMenu(
              e.currentTarget,
              (Object.keys(SORT_LABEL) as PinSort[]).map((k) => ({
                label: SORT_LABEL[k],
                checked: sort === k,
                onSelect: () => prefs.set({ pinSort: k }),
              })),
            )
          }
        />
      </div>
      {open &&
        (list.length === 0 ? (
          <div className="pins-empty">
            <Icon name="pin" size={14} />
            <span>{t("Nothing pinned yet", "Burada bir şey yok")}</span>
          </div>
        ) : (
          <div className="pins-list">
            {list.map((p) => (
              <button
                key={p.slug}
                type="button"
                className="nav-item pin-item"
                data-active={activeSlug === p.slug ? "" : undefined}
                onClick={() => navigate({ name: "channel", slug: p.slug })}
                onContextMenu={channelContext(p)}
              >
                <Avatar src={p.avatar} name={p.name} size={16} />
                <span className="pin-name">{p.name}</span>
                {live[p.slug]?.live && <LiveDot />}
              </button>
            ))}
          </div>
        ))}
    </div>
  );
}

function Account() {
  const me = useMe();
  const ready = useStore(auth, (s) => s.ready);
  const busy = useStore(auth, (s) => s.signingIn);
  if (!ready) return <div className="side-account" />;
  if (!me)
    return (
      <div className="side-account">
        <button type="button" className="nav-item" disabled={busy} onClick={() => void signIn()}>
          <Icon name="login" size={14} />
          <span>{busy ? t("Sign-in window open", "Giriş penceresi açık") : t("Sign in", "Giriş yap")}</span>
        </button>
      </div>
    );
  return (
    <div className="side-account">
      <button
        type="button"
        className="nav-item"
        onClick={(e) =>
          openMenu(
            e.currentTarget,
            [
              { label: t("My profile (kick.com)", "Profilim (kick.com)"), icon: "external", onSelect: () => openExternal(kickUrl(me.slug)) },
              { sep: true },
              { label: t("Sign out", "Çıkış yap"), icon: "logout", onSelect: () => void signOut() },
            ],
            { side: "top" },
          )
        }
      >
        <Avatar src={me.avatar} name={me.username} size={18} />
        <span className="pin-name">{me.username}</span>
        <Icon name="more" size={14} className="muted" />
      </button>
    </div>
  );
}

export function Sidebar() {
  const route = useRoute();
  const is = (...names: Route["name"][]) => names.includes(route.name);
  return (
    <nav className="sidebar" aria-label={t("Navigation", "Gezinme")}>
      <div className="side-scroll">
        <div className="side-group">
          <NavItem icon="home" label={t("Home", "Ana sayfa")} to={{ name: "home" }} active={is("home")} />
          <NavItem icon="search" label={t("Search", "Ara")} to={{ name: "search" }} active={is("search")} />
          <NavItem icon="history" label={t("Recently watched", "Son izlenenler")} to={{ name: "recent" }} active={is("recent")} />
        </div>
        <div className="side-group">
          <div className="side-label">{t("Library", "Kitaplık")}</div>
          <NavItem icon="users" label={t("Following", "Takip edilenler")} to={{ name: "following" }} active={is("following")} />
          <NavItem icon="grid" label={t("Categories", "Kategoriler")} to={{ name: "categories" }} active={is("categories", "category")} />
          <NavItem icon="clip" label={t("Clips", "Klipler")} to={{ name: "clips" }} active={is("clips")} />
        </div>
        <Pinned activeSlug={route.name === "channel" ? route.slug : null} />
      </div>
      <Account />
    </nav>
  );
}
