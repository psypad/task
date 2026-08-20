interface Props {
  zoomOutLabel: string | null; // e.g. "⌄ 2026" in month view; null hides it
  title: string;
  subtitle?: string; // mono suffix, e.g. "Day 62"
  onZoomOut: () => void;
  onToday: () => void;
  onPrev: () => void;
  onNext: () => void;
  goalsOpen: boolean;
  onToggleGoals: () => void;
  onOpenSettings: () => void;
}

export default function TopBar(p: Props) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-hairline px-4">
      {p.zoomOutLabel ? (
        <button
          onClick={p.onZoomOut}
          title="Zoom out (Esc)"
          className="rounded px-2 py-1 font-mono text-sm text-secondary hover:bg-raised hover:text-primary"
        >
          ⌄ {p.zoomOutLabel}
        </button>
      ) : (
        <span className="w-2" />
      )}
      <h1 className="text-[15px] font-semibold">
        {p.title}
        {p.subtitle && (
          <span className="ml-3 font-mono text-sm font-normal text-secondary">{p.subtitle}</span>
        )}
      </h1>
      <div className="ml-auto flex items-center gap-1">
        <button
          onClick={p.onToday}
          title="Jump to today (T)"
          className="rounded border border-hairline px-2.5 py-1 text-sm text-secondary hover:bg-raised hover:text-primary"
        >
          Today
        </button>
        <button
          onClick={p.onPrev}
          title="Previous (←)"
          className="rounded px-2 py-1 font-mono text-secondary hover:bg-raised hover:text-primary"
        >
          ⟨
        </button>
        <button
          onClick={p.onNext}
          title="Next (→)"
          className="rounded px-2 py-1 font-mono text-secondary hover:bg-raised hover:text-primary"
        >
          ⟩
        </button>
        <button
          onClick={p.onToggleGoals}
          title="Goals (G)"
          className={`rounded px-2.5 py-1 text-sm ${
            p.goalsOpen ? "bg-raised text-primary" : "text-secondary hover:bg-raised hover:text-primary"
          }`}
        >
          Goals
        </button>
        <button
          onClick={p.onOpenSettings}
          title="Settings"
          className="rounded px-2 py-1 text-secondary hover:bg-raised hover:text-primary"
        >
          ⚙
        </button>
      </div>
    </header>
  );
}
