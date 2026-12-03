import { useEffect, useMemo, useState } from "react";
import BrandLogo from "../components/BrandLogo";
import Toolbar from "../components/Toolbar";
import type { DueCard, MapEdge, MapFile, MapPage } from "../../electron/contract";

type Filter = "all" | "review" | "strong";

const empty: MapPage = { files: [], edges: [] };

function nameOf(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

function statusLabel(file: MapFile): string {
  if (file.status === "understood") return "Strong understanding";
  if (file.status === "in-progress") return "In progress";
  if (file.status === "skipped") return "Not a core file";
  return "Needs review";
}

function arrange(files: MapFile[], edges: MapEdge[]) {
  const links = new Map<string, number>();
  for (const edge of edges) {
    links.set(edge.fromPath, (links.get(edge.fromPath) ?? 0) + 1);
    links.set(edge.toPath, (links.get(edge.toPath) ?? 0) + 1);
  }
  const hub = [...files].sort((a, b) => (links.get(b.path) ?? 0) - (links.get(a.path) ?? 0))[0];
  const rest = files.filter((file) => file.path !== hub?.path);
  const placed = new Map<string, { x: number; y: number }>();
  const cx = 360;
  const cy = 300;
  if (hub) placed.set(hub.path, { x: cx, y: cy });
  rest.forEach((file, index) => {
    const turn = rest.length <= 1 ? 0 : (index / rest.length) * Math.PI * 2 - Math.PI / 2;
    const neighbor = edges.some((edge) =>
      (edge.fromPath === file.path && edge.toPath === hub?.path) ||
      (edge.toPath === file.path && edge.fromPath === hub?.path));
    const ring = neighbor ? 168 : 248;
    const squash = 0.82;
    placed.set(file.path, {
      x: cx + Math.cos(turn) * ring,
      y: cy + Math.sin(turn) * ring * squash,
    });
  });
  return placed;
}

function bend(x1: number, y1: number, x2: number, y2: number): string {
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = y1 - y2;
  const dy = x2 - x1;
  const length = Math.hypot(dx, dy) || 1;
  const bow = 28;
  return `M ${x1} ${y1} Q ${mx + (dx / length) * bow} ${my + (dy / length) * bow} ${x2} ${y2}`;
}

const hubDots = (() => {
  const radius = 36;
  const step = 5.6;
  const span = Math.ceil(radius / step);
  const dots: { x: number; y: number; r: number; fill: string }[] = [];
  for (let row = -span; row <= span; row++) {
    for (let col = -span; col <= span; col++) {
      const x = col * step;
      const y = row * step;
      const distance = Math.hypot(x, y);
      if (distance > radius) continue;
      const t = distance / radius;
      const light = Math.round(214 - t * 78);
      dots.push({ x, y, r: 1.42 - t * 0.52, fill: `rgb(${light} ${light + 4} ${light - 1})` });
    }
  }
  return dots;
})();

export default function MapAllScreen() {
  const [page, setPage] = useState<MapPage>(empty);
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [due, setDue] = useState<DueCard[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        if (!window.drawbridge) throw new Error("Open the desktop app to load the map.");
        const [result, dueResult] = await Promise.all([
          window.drawbridge.readMap(), window.drawbridge.readDue(),
        ]);
        if (!active) return;
        if (!result.ok) throw new Error(result.error);
        setPage(result.data);
        setSelected(result.data.files[0]?.path ?? null);
        setDue(dueResult.ok ? dueResult.data.cards.filter((card) => card.topic) : []);
      } catch (e) {
        if (!active) return;
        setPage(empty);
        setDue([]);
        setError(e instanceof Error ? e.message : "The map is unavailable.");
      }
    })();
    return () => { active = false; };
  }, []);

  const matches = (file: MapFile) => {
    if (filter === "strong") return file.status === "understood";
    if (filter === "review") return file.core && file.status !== "understood" && file.status !== "skipped";
    return true;
  };
  const files = page.files;
  const edges = page.edges;
  const showReview = files.some((file) => file.core && file.status !== "understood" && file.status !== "skipped");
  const showStrong = files.some((file) => file.status === "understood");
  useEffect(() => {
    if ((filter === "review" && !showReview) || (filter === "strong" && !showStrong)) setFilter("all");
  }, [filter, showReview, showStrong]);
  const current = files.find((file) => file.path === selected) ?? files[0] ?? null;
  const points = useMemo(() => arrange(files, edges), [files, edges]);
  const linked = current ? edges.filter((edge) => edge.fromPath === current.path || edge.toPath === current.path) : [];
  const reviewFirst = [...page.files].filter((file) => file.core && file.status !== "skipped").sort((a, b) => a.score - b.score).slice(0, 3);

  return (
    <div className="relative size-full file-map-screen">
      <Toolbar active="map" />
      <BrandLogo className="absolute top-[45px] left-[184px] h-[70px] w-[190px] object-contain" />
      <section className="file-map-board" aria-label="File map">
        <div className="file-map-filters" role="group" aria-label="Map filters">
          {([
            ["all", "All Files"],
            ...(showReview ? [["review", "Needs Review"] as const] : []),
            ...(showStrong ? [["strong", "Strong"] as const] : []),
          ] as const).map(([value, label]) => (
            <button className={filter === value ? "is-on" : ""} key={value} type="button" onClick={() => setFilter(value)}>{label}</button>
          ))}
        </div>
        {error && <p className="file-map-empty">{error}</p>}
        {!error && files.length === 0 && <p className="file-map-empty">No files in this view yet. A file appears after a check on it is passed.</p>}
        <svg className="file-map-svg" viewBox="0 0 720 600">
          <defs>
            <pattern id="file-stipple-pattern" width="5.6" height="5.6" patternUnits="userSpaceOnUse">
              <circle cx="1.15" cy="1.15" r="0.82" fill="white" />
            </pattern>
            <mask id="file-stipple" maskUnits="userSpaceOnUse" x="0" y="0" width="720" height="600">
              <rect width="720" height="600" fill="url(#file-stipple-pattern)" />
            </mask>
          </defs>
          {edges.map((edge) => {
            const from = points.get(edge.fromPath);
            const to = points.get(edge.toPath);
            if (!from || !to) return null;
            const active = current && (edge.fromPath === current.path || edge.toPath === current.path);
            return <path key={edge.fromPath + edge.toPath + edge.kind} d={bend(from.x, from.y, to.x, to.y)} className={active ? "is-active" : ""} />;
          })}
          {files.map((file) => {
            const point = points.get(file.path);
            if (!point) return null;
            const hub = Math.hypot(point.x - 360, point.y - 300) < 8;
            const radius = hub ? 36 : 10 + file.score * 7;
            return (
              <g key={file.path} className={matches(file) ? "" : "is-dim"} onClick={() => setSelected(file.path)}>
                {hub ? hubDots.map((dot) => (
                  <circle key={dot.x + "," + dot.y} cx={point.x + dot.x} cy={point.y + dot.y} r={dot.r} fill={dot.fill} />
                )) : (
                  <circle cx={point.x} cy={point.y} r={radius} mask="url(#file-stipple)" className={"file-map-node status-" + file.status} />
                )}
                {file.path === current?.path && (
                  <circle cx={point.x} cy={point.y} r={radius + (hub ? 8 : 5)} className="file-map-ring" />
                )}
              </g>
            );
          })}
          {files.map((file) => {
            const point = points.get(file.path);
            if (!point) return null;
            const label = nameOf(file.path);
            const hub = Math.hypot(point.x - 360, point.y - 300) < 8;
            const radius = hub ? 36 : 10 + file.score * 7;
            const width = label.length * 7.2 + 12;
            const outside = point.x >= 360;
            const x = outside ? point.x + radius + 6 : point.x - radius - 6 - width;
            const y = point.y - 11;
            return (
              <g key={file.path + "-label"} className={"file-map-label" + (matches(file) ? "" : " is-dim")} onClick={() => setSelected(file.path)}>
                <rect x={x} y={y} width={width} height={22} rx="6" />
                <text x={x + 6} y={point.y + 4}>{label}</text>
              </g>
            );
          })}
        </svg>
        <p className="file-map-legend"><span>Needs review</span><i /><span>Strong understanding</span></p>
      </section>
      <aside className="file-map-side">
        <section className="file-map-card" aria-label="Selected file">
          <h2>Selected File</h2>
          {current ? (
            <>
              <p className="file-map-selected-name">{nameOf(current.path)}</p>
              {current.concept && <p className="file-map-weak">Weak point: {current.concept}</p>}
              <p className="file-map-score">{Math.round(current.score * 100)}% <span>{statusLabel(current)}</span></p>
              <p className="file-map-linked-label">Linked files</p>
              <p className="file-map-linked">{linked.length === 0 ? "None saved" : linked.map((edge) => nameOf(edge.fromPath === current.path ? edge.toPath : edge.fromPath)).join(" · ")}</p>
              <button className="file-map-review" type="button" onClick={() => { void window.drawbridge?.openRecall(current.topic || current.concept || nameOf(current.path)); }}>Review this file</button>
            </>
          ) : <p className="file-map-linked">Select a file on the map.</p>}
        </section>
        <section className="file-map-card" aria-label="Functions due for review">
          <h2>Due functions</h2>
          {due.length === 0 && <p className="file-map-linked">Nothing is due.</p>}
          <ul className="file-map-due">
            {due.map((card) => {
              const file = files.find((item) => item.topic === card.topic);
              const chosen = file !== undefined && current?.path === file.path;
              return (
                <li key={(card.topic ?? card.concept) + card.dueAt}>
                  {file ? (
                    <button className={chosen ? "is-on" : ""} type="button" onClick={() => { setFilter("all"); setSelected(file.path); }}>
                      {card.topic}
                    </button>
                  ) : (
                    <>
                      <span>{card.topic}</span>
                      <button className="file-map-review" type="button" onClick={() => { void window.drawbridge?.openRecall(card.topic ?? ""); }}>Review</button>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
        <section className="file-map-card" aria-label="Review first">
          <h2>Review first</h2>
          {reviewFirst.length === 0 && <p className="file-map-linked">No checked files yet.</p>}
          {reviewFirst.map((file) => (
            <button key={file.path} type="button" onClick={() => { setFilter("all"); setSelected(file.path); }}>
              <span>{nameOf(file.path)}</span>
              <i style={{ width: Math.max(8, file.score * 92) }} />
              <strong>{Math.round(file.score * 100)}%</strong>
            </button>
          ))}
        </section>
      </aside>
    </div>
  );
}
