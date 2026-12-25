import {
  forwardRef,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import type { ApiError } from "../api/commands";
import { t } from "../lib/i18n";
import { auth, signIn } from "../state/auth";
import { useStore } from "../lib/store";
import { ERROR_COPY } from "../state/toasts";
import { Icon, type IconName } from "./Icon";

// ---------------------------------------------------------------- images

/** Image that fades in once decoded and degrades to a quiet surface (or initial) when broken. */
export function Img({
  src,
  alt = "",
  className,
  fallback,
  onFail,
}: {
  src: string | null;
  alt?: string;
  className?: string;
  fallback?: ReactNode;
  onFail?: () => void;
}) {
  const [state, setState] = useState<"loading" | "ok" | "err">(src ? "loading" : "err");
  const [prevSrc, setPrevSrc] = useState(src);
  if (prevSrc !== src) {
    setPrevSrc(src);
    setState(src ? "loading" : "err");
  }
  return (
    <span className={`img ${className ?? ""}`} data-state={state}>
      {src && state !== "err" && (
        <img
          src={src}
          alt={alt}
          draggable={false}
          decoding="async"
          loading="lazy"
          onLoad={() => setState("ok")}
          onError={() => {
            setState("err");
            onFail?.();
          }}
        />
      )}
      {state === "err" && fallback}
    </span>
  );
}

export function Avatar({
  src,
  name,
  size,
  live,
  onAir,
  className,
}: {
  src: string | null;
  name: string;
  size: number;
  live?: boolean;
  /** A red ring with a live tag at its foot. */
  onAir?: boolean;
  className?: string;
}) {
  return (
    <span className={`avatar ${className ?? ""}`} data-on-air={onAir ? "" : undefined} style={{ width: size, height: size }}>
      <Img
        src={src}
        className="avatar-img"
        fallback={
          <span className="avatar-fallback" style={{ fontSize: Math.max(9, Math.round(size * 0.42)) }}>
            {name.slice(0, 1).toUpperCase()}
          </span>
        }
      />
      {live && <span className="live-dot avatar-live" />}
      {onAir && <span className="on-air">{t("LIVE", "CANLI")}</span>}
    </span>
  );
}

export function LiveDot({ className }: { className?: string }) {
  return <span className={`live-dot ${className ?? ""}`} aria-label={t("Live", "Canlı")} />;
}

export function Verified({ size = 13 }: { size?: number }) {
  return (
    <span className="verified" data-tip={t("Verified channel", "Doğrulanmış kanal")}>
      <Icon name="verified" size={size} />
    </span>
  );
}

// ---------------------------------------------------------------- buttons

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: IconName;
  tip?: string;
  tipKey?: string;
  tipSide?: "top" | "bottom" | "left" | "right";
  active?: boolean;
};

/** Square bordered icon button (28 px), as in the reference page header. */
export const IconButton = forwardRef<HTMLButtonElement, BtnProps & { variant?: "bordered" | "ghost" | "glyph" }>(
  function IconButton({ icon, tip, tipKey, tipSide, active, variant = "bordered", className, children, ...rest }, ref) {
    return (
      <button
        ref={ref}
        type="button"
        className={`ibtn ibtn-${variant} ${className ?? ""}`}
        data-tip={tip}
        data-tip-key={tipKey}
        data-tip-side={tipSide}
        data-active={active ? "" : undefined}
        aria-label={tip}
        aria-pressed={active}
        {...rest}
      >
        {icon && <Icon name={icon} size={variant === "glyph" ? 14 : 16} />}
        {children}
      </button>
    );
  },
);

export function Button({
  icon,
  children,
  variant = "secondary",
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon?: IconName; variant?: "primary" | "secondary" | "quiet" }) {
  return (
    <button type="button" className={`btn btn-${variant} ${className ?? ""}`} {...rest}>
      {icon && <Icon name={icon} size={14} />}
      {children}
    </button>
  );
}

// ---------------------------------------------------------------- states

export function Skel({ w, h, r = 4, className }: { w?: number | string; h: number | string; r?: number; className?: string }) {
  return <span className={`skel ${className ?? ""}`} style={{ width: w, height: h, borderRadius: r }} />;
}

export function EmptyState({ icon, title, body, children }: { icon: IconName; title: string; body?: string; children?: ReactNode }) {
  return (
    <div className="state">
      <span className="state-icon">
        <Icon name={icon} size={16} />
      </span>
      <div className="state-title">{title}</div>
      {body && <div className="state-body">{body}</div>}
      {children && <div className="state-actions">{children}</div>}
    </div>
  );
}

const ERROR_ICON: Record<ApiError["kind"], IconName> = {
  network: "wifiOff",
  notFound: "search",
  unauthorized: "user",
  blocked: "alert",
  rateLimited: "clock",
  invalid: "alert",
  internal: "alert",
};

export function ErrorState({ error, onRetry, compact }: { error: ApiError; onRetry?: () => void; compact?: boolean }) {
  const copy = ERROR_COPY[error.kind];
  const content = (
    <>
      {error.kind === "unauthorized" ? (
        <Button variant="primary" icon="login" onClick={() => void signIn()}>
          {t("Sign in", "Giriş yap")}
        </Button>
      ) : (
        onRetry &&
        error.kind !== "notFound" &&
        error.kind !== "invalid" && (
          <Button icon="refresh" onClick={onRetry}>
            {t("Try again", "Tekrar dene")}
          </Button>
        )
      )}
    </>
  );
  if (compact)
    return (
      <div className="state-inline">
        <Icon name={ERROR_ICON[error.kind]} size={14} />
        <span>{copy.title}</span>
        {content}
      </div>
    );
  return (
    <EmptyState icon={ERROR_ICON[error.kind]} title={copy.title} body={copy.body}>
      {content}
    </EmptyState>
  );
}

/** Full sign-in state for session pages. */
export function SignInState({ title, body }: { title: string; body: string }) {
  const busy = useStore(auth, (s) => s.signingIn);
  return (
    <EmptyState icon="user" title={title} body={body}>
      <Button variant="primary" icon="login" disabled={busy} onClick={() => void signIn()}>
        {busy ? t("Sign-in window open", "Giriş penceresi açık") : t("Sign in", "Giriş yap")}
      </Button>
    </EmptyState>
  );
}

/** One quiet line asking to sign in (Ana sayfa). */
export function SignInLine({ text }: { text: string }) {
  const busy = useStore(auth, (s) => s.signingIn);
  return (
    <div className="signin-line">
      <Icon name="user" size={14} />
      <span>{text}</span>
      <button type="button" className="link" disabled={busy} onClick={() => void signIn()}>
        {busy ? t("Sign-in window open", "Giriş penceresi açık") : t("Sign in", "Giriş yap")}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- sections

export function Section({
  title,
  right,
  children,
  className,
}: {
  title: string;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`section ${className ?? ""}`}>
      <header className="section-head">
        <h2>{title}</h2>
        {right && <div className="section-right">{right}</div>}
      </header>
      {children}
    </section>
  );
}

/** Horizontal row with ‹ › paging buttons rendered into the section header. */
export function Carousel({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const start = el.scrollLeft <= 1;
    const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1;
    setEdges((e) => (e.start === start && e.end === end ? e : { start, end }));
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    for (const child of Array.from(el.children)) ro.observe(child);
    return () => ro.disconnect();
  }, [measure, children]);

  const page = (dir: number) => {
    const el = ref.current;
    if (!el) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * Math.max(200, el.clientWidth - 80), behavior: reduce ? "auto" : "smooth" });
  };

  return (
    <Section
      title={title}
      className={className}
      right={
        edges.start && edges.end ? undefined : (
          <>
            <IconButton icon="back" variant="bordered" className="ibtn-sm" tip={t("Previous", "Önceki")} disabled={edges.start} onClick={() => page(-1)} />
            <IconButton icon="forward" variant="bordered" className="ibtn-sm" tip={t("Next", "Sonraki")} disabled={edges.end} onClick={() => page(1)} />
          </>
        )
      }
    >
      <div className="carousel" ref={ref} onScroll={measure}>
        {children}
      </div>
    </Section>
  );
}

/** Page header row: cover, title, meta line, actions on the right. */
export function PageHeader({
  cover,
  title,
  meta,
  actions,
}: {
  cover?: ReactNode;
  title: ReactNode;
  meta?: ReactNode[];
  actions?: ReactNode;
}) {
  const parts = (meta ?? []).filter((m) => m !== null && m !== undefined && m !== false && m !== "");
  return (
    <header className="page-head">
      {cover}
      <div className="page-head-text">
        <h1 className="page-title">{title}</h1>
        {parts.length > 0 && (
          <div className="page-meta">
            {parts.map((m, i) => (
              <span key={i}>
                {i > 0 && <span className="bullet">•</span>}
                {m}
              </span>
            ))}
          </div>
        )}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

/** Re-renders every `ms` so relative times and uptimes stay current. */
export function useNow(ms = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}
