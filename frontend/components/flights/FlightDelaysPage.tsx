"use client";
import { AllMetrics, useScenarioLab } from "@/components/classification/ScenarioLabContext";
import { LabDashboard } from "@/components/classification/LabDashboard";
import type { Model as LabModel, Report as LabReport } from "@/components/classification/labTypes";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, ReferenceLine,
  LineChart, Line, CartesianGrid,
} from "@/components/classification/charts/ScenarioCharts";
import { Card, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import {
  HeroCard, MetricTile, NarrativeCard, SparkRunCard, ImportanceCard,
  BinaryConfusion, SectionTitle, ReportError, ReportSkeleton, PALETTE,
} from "@/components/classification/original/reportUi";
import { FBetaThresholdCard } from "@/components/classification/original/FBetaThresholdCard";
import { AveragePrecisionCard } from "@/components/classification/original/AveragePrecisionCard";
import { BrierScoreCard } from "@/components/classification/original/BrierScoreCard";
import {
  FlightsReport, BinaryModel, REPORT_SLUGS, useReport,
  countsAt, countsAtIdx, bestCostIdx, costPer1000,
  fmtPct, fmtNum, fmtInt, fmtCompact, isNum,
} from "@/lib/data/reports";
import { fullMetrics, getAp, getBrier, brierNoSkill, brierSkill } from "@/lib/data/binaryMetrics";

const MONTHS = ["Янв", "Фев", "Мар", "Апр", "Май", "Июн", "Июл", "Авг", "Сен", "Окт", "Ноя", "Дек"];

/* ---------- калькулятор цены ошибок ---------- */
function CostExplorer({
  model, models, cfp, cfn, unit, setCfp, setCfn, thr, onThr, defaults, onReset,
}: {
  model: BinaryModel;
  models: BinaryModel[];
  cfp: number;
  cfn: number;
  unit: string;
  setCfp: (v: number) => void;
  setCfn: (v: number) => void;
  thr: number | null;
  onThr: (t: number | null) => void;
  defaults: { fp: number; fn: number };
  onReset: () => void;
}) {
  const sw = model.sweep;
  const shown = thr ?? model.threshold;
// Ищем порог с минимальной ценой потерь; при равенстве цены — самый низкий порог.
const { bestThr, bestCost } = useMemo(() => {
  let minCost = Infinity;
  let bestThreshold = sw.thresholds[0] ?? 0;
  for (let i = 0; i < sw.thresholds.length; i += 1) {
    const t = sw.thresholds[i];
    const cost = costPer1000(countsAtIdx(sw, i), cfp, cfn);
    if (!Number.isFinite(t) || !Number.isFinite(cost)) continue;
    if (cost < minCost - 1e-9 || (Math.abs(cost - minCost) <= 1e-9 && t < bestThreshold)) {
      minCost = cost;
      bestThreshold = t;
    }
  }
  if (!Number.isFinite(minCost)) {
    const fallback = bestCostIdx(sw, cfp, cfn);
    return {
      bestThr: sw.thresholds[fallback] ?? 0,
      bestCost: costPer1000(countsAtIdx(sw, fallback), cfp, cfn),
    };
  }
  return { bestThr: bestThreshold, bestCost: minCost };
}, [sw, cfp, cfn]);
  const cur = costPer1000(thr === null ? model.confusion_counts : countsAt(sw, thr), cfp, cfn);
  const baselines = models.filter((m) => m.is_baseline);
  const theory = cfp + cfn > 0 ? cfp / (cfp + cfn) : 0.5;

  const data = useMemo(
    () => sw.thresholds.map((t, i) => ({ t, cost: costPer1000(countsAtIdx(sw, i), cfp, cfn) })),
    [sw, cfp, cfn]
  );

  const field = (label: string, v: number, set: (n: number) => void) => (
    <label className="flex flex-col gap-1 text-xs text-slate-500">
      {label}
      <div className="flex items-center gap-2">
        <input
          type="number"
          min={0}
          step={5}
          value={v}
          onChange={(e) => {
            const n = parseFloat(e.target.value);
            set(Number.isFinite(n) && n >= 0 ? n : 0);
          }}
          className="w-28 rounded-lg border border-border bg-transparent px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
        />
        <span>{unit}</span>
      </div>
    </label>
  );

  return (
    <Card>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <SectionTitle>Цена ошибок</SectionTitle>
        <button
          onClick={onReset}
          title={`вернуть FP = ${defaults.fp} ${unit}, FN = ${defaults.fn} ${unit}`}
          className="text-xs px-3 py-1 rounded-lg border border-border text-slate-500 hover:border-indigo-500/50"
        >
          сбросить цены
        </button>
      </div>

      <div className="flex flex-wrap gap-6 mt-4 items-end">
        {field("FP — ложная тревога", cfp, setCfp)}
        {field("FN — пропущенная задержка", cfn, setCfn)}
        <div className="text-xs text-slate-500 pb-2">
          для откалиброванной модели оптимальный порог ≈ <b className="font-mono">{theory.toFixed(2)}</b>
        </div>
      </div>

      <div className="grid sm:grid-cols-3 gap-2 mt-4">
        <div className="rounded-lg bg-slate-500/5 px-3 py-2">
          <p className="text-[10px] uppercase tracking-wide text-slate-500">Сейчас (порог {shown.toFixed(2)})</p>
          <p className="text-lg font-black">{fmtInt(cur)} {unit}</p>
        </div>
        <div className="rounded-lg bg-emerald-500/10 px-3 py-2">
          <p className="text-[10px] uppercase tracking-wide text-emerald-500">Оптимум на тестовой сетке</p>
          <p className="text-lg font-black text-emerald-500">{fmtInt(bestCost)} {unit}</p>
          <p className="text-[11px] text-slate-500">порог {bestThr.toFixed(2)}</p>
        </div>
        <button
          onClick={() => onThr(bestThr)}
          className="rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 py-2 text-sm font-semibold text-indigo-500 hover:bg-indigo-500/20 transition-colors"
        >
          Применить порог {bestThr.toFixed(2)}
        </button>
      </div>
      <p className="text-[11px] text-slate-500 mt-2">
        Оптимум найден по тестовой сетке, поэтому слегка оптимистичен: в ноутбуке порог подбирался на отдельной валидации.
      </p>

      <div className="mt-4">
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={data} margin={{ left: 0, right: 12, top: 8 }}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
            <XAxis dataKey="t" type="number" domain={[0, 1]} tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} width={52} tickFormatter={(v: number) => fmtCompact(v)} />
            <Tooltip
              contentStyle={{ fontSize: 12, borderRadius: 12 }}
              formatter={(v: number) => `${fmtInt(v)} ${unit}`}
              labelFormatter={(l) => `порог ${Number(l).toFixed(2)}`}
            />
            {baselines.map((b, i) => (
              <ReferenceLine
                key={b.name}
                y={costPer1000(b.confusion_counts, cfp, cfn)}
                stroke={i === 0 ? "#f43f5e" : "#f59e0b"}
                strokeDasharray="5 4"
                label={{ value: b.name.replace("Baseline · ", ""), fontSize: 10, fill: "#94a3b8", position: "insideTopRight" }}
              />
            ))}
            <ReferenceLine x={bestThr} stroke="#34d399" strokeDasharray="3 3" />
            <ReferenceLine x={shown} stroke="#6366f1" strokeDasharray="4 4" />
            <Line type="monotone" dataKey="cost" name="Потери" stroke="#8b5cf6" strokeWidth={2.5} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
        <p className="text-[11px] text-slate-500">
          Потери на 1000 рейсов. Фиолетовая — модель, пунктир — baseline'ы без модели; зелёная вертикаль — оптимум, синяя — текущий порог.
        </p>
      </div>
    </Card>
  );
}

/* ---------- EDA ---------- */
function RateBars({
  title, data, xKey, prevalence, horizontal = false, fmtX,
}: {
  title: string;
  data: { n: number; rate: number; [k: string]: string | number }[];
  xKey: string;
  prevalence: number;
  horizontal?: boolean;
  fmtX?: (v: string | number) => string;
}) {
  const rows = data.map((d) => ({ ...d, label: fmtX ? fmtX(d[xKey]) : String(d[xKey]), pct: d.rate * 100 }));
  const h = horizontal ? Math.max(260, rows.length * 24) : 240;
  return (
    <Card>
      <SectionTitle>{title}</SectionTitle>
      <ResponsiveContainer width="100%" height={h}>
        {horizontal ? (
          <BarChart data={rows} layout="vertical" margin={{ left: 10 }}>
            <XAxis type="number" tick={{ fontSize: 11 }} unit="%" />
            <YAxis dataKey="label" type="category" width={110} tick={{ fontSize: 11 }} />
            <Tooltip contentStyle={{ fontSize: 12, borderRadius: 12 }} formatter={(v: number) => `${v.toFixed(1)}%`} />
            <ReferenceLine x={prevalence * 100} stroke="#94a3b8" strokeDasharray="4 4" />
            <Bar dataKey="pct" radius={[0, 8, 8, 0]}>
              {rows.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
            </Bar>
          </BarChart>
        ) : (
          <BarChart data={rows}>
            <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={0} />
            <YAxis tick={{ fontSize: 11 }} unit="%" width={40} />
            <Tooltip contentStyle={{ fontSize: 12, borderRadius: 12 }} formatter={(v: number) => `${v.toFixed(1)}%`} />
            <ReferenceLine y={prevalence * 100} stroke="#94a3b8" strokeDasharray="4 4" />
            <Bar dataKey="pct" radius={[6, 6, 0, 0]} fill="#6366f1" />
          </BarChart>
        )}
      </ResponsiveContainer>
    </Card>
  );
}

/* ---------- таблица моделей ---------- */
// Keep the comparison aligned with the twelve metric tiles and the hero cost.
const FLIGHT_COMPARISON_METRICS = [
  ["cost_per_1000", "Cost / 1000", true],
  ["sensitivity", "Sensitivity / TPR", false],
  ["precision", "Precision (+)", false],
  ["average_precision", "Average Precision", false],
  ["specificity", "Specificity / TNR", false],
  ["npv", "NPV", false],
  ["mcc", "MCC", false],
  ["brier_score", "Brier Score", true],
  ["brier_skill_score", "Brier Skill Score", false],
  ["f05", "F0.5 · задержка", false],
  ["f2", "F2.0 · задержка", false],
  ["f05Neg", "F0.5 · вовремя", false],
  ["f2Neg", "F2.0 · вовремя", false],
  ["train_sec", "Время обучения", true],
] as const;

type ComparisonKey = typeof FLIGHT_COMPARISON_METRICS[number][0];
type ComparisonValues = Partial<Record<ComparisonKey, number | null>>;

function comparisonValues(original: BinaryModel | undefined, lab: LabModel | undefined, cfp: number, cfn: number, prevalence: number): ComparisonValues {
  // Use one experiment per row: lab test when available; original test otherwise.
  if (lab) {
    const saved = lab.test.metrics;
    const matrix = lab.test.confusion_matrix;
    const valid = matrix?.length === 2 && matrix.every(row => row.length === 2 && row.every(v => Number.isFinite(v) && v >= 0));
    const counts = valid && matrix ? { tn: matrix[0][0], fp: matrix[0][1], fn: matrix[1][0], tp: matrix[1][1] } : undefined;
    const derived = counts ? fullMetrics(counts) : undefined;
    const curve = lab.test.probability?.[1];
    return {
      cost_per_1000: counts ? costPer1000(counts, cfp, cfn) : null,
      sensitivity: saved.sensitivity ?? saved.recall ?? derived?.sensitivity,
      precision: saved.precision ?? derived?.precision,
      average_precision: saved.average_precision ?? curve?.average_precision,
      specificity: saved.specificity ?? derived?.specificity,
      npv: saved.npv ?? derived?.npv,
      mcc: saved.mcc ?? derived?.mcc,
      brier_score: saved.brier_score,
      f05: saved.f05 ?? derived?.f05,
      f2: saved.f2 ?? derived?.f2,
      brier_skill_score: saved.brier_skill_score,
      f05Neg: derived?.f05Neg,
      f2Neg: derived?.f2Neg,
    };
  }
  if (!original) return {};
  const counts = original.confusion_counts;
  const derived = fullMetrics(counts);
  return { ...derived, cost_per_1000: costPer1000(counts, cfp, cfn),
    average_precision: getAp(original), brier_score: getBrier(original),
    brier_skill_score: brierSkill(getBrier(original), prevalence) };
}

type FlightComparisonRow = {
  choice: FlightModelChoice;
  source: "lab.json" | "report.json";
  values: ComparisonValues;
  base: boolean;
  trainSource: string;
};

const comparisonFinite = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

function comparisonFormat(v: number | null | undefined, key: ComparisonKey, unit: string) {
  if (!comparisonFinite(v)) return "—";
  if (key === "cost_per_1000") return `${fmtInt(v)} ${unit}`;
  if (key === "train_sec") {
    if (v < 60) return `${Number.isInteger(v) ? v : v.toFixed(2).replace(/0$/, "")} с`;
    const seconds = Math.round(v);
    return `${Math.floor(seconds / 60)} мин ${seconds % 60} с`;
  }
  return fmtNum(v, 4);
}

function comparisonSquircle(w: number, h: number, r: number, k = 5) {
  return `path("M ${w-r} 0 C ${w-k} 0 ${w} ${k} ${w} ${r} C ${w} ${h-k} ${w-k} ${h} ${w-r} ${h} L ${r} ${h} C ${k} ${h} 0 ${h-k} 0 ${r} C 0 ${k} ${k} 0 ${r} 0 Z")`;
}

function ComparisonSpinButton({ row, active, onSelect, unit, filterId }: {
  row: FlightComparisonRow; active: boolean; onSelect: () => void; unit: string; filterId: string;
}) {
  const face = useRef<HTMLSpanElement>(null);
  const border = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const f = face.current, b = border.current;
    if (!f || !b) return;
    const measure = () => {
      const w = Math.ceil(f.offsetWidth), h = f.offsetHeight;
      if (!w || !h) return;
      f.style.clipPath = comparisonSquircle(w, h, h / 2);
      b.style.clipPath = comparisonSquircle(w + 6, h + 6, h / 2 + 3);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(f);
    return () => observer.disconnect();
  }, []);
  const name = row.choice.name;
  const short = row.base ? name.replace(/^Baseline\s*[·:–—-]\s*/i, "") : name.replace(/^LogReg\s*·\s*Elastic Net$/i, "Elastic Net");
  return (
    <button type="button" aria-pressed={active} onClick={onSelect} className={`mc-btn${row.base ? " is-base" : ""}`}>
      <span aria-hidden="true" className="mc-spin mc-spin-blur" style={{ filter: `blur(2em) url(#${filterId}-1)` }} />
      <span aria-hidden="true" className="mc-spin mc-spin-intense" style={{ filter: `blur(.25em) url(#${filterId}-2)` }} />
      <span ref={border} className="mc-border">
        <span aria-hidden="true" className="mc-spin mc-spin-inside" style={{ filter: `blur(2px) url(#${filterId}-3)` }} />
        <span ref={face} className="mc-face"><b>{short}{row.choice.is_best ? " ★" : ""}</b><small>{comparisonFormat(row.values.cost_per_1000, "cost_per_1000", unit)}</small></span>
      </span>
    </button>
  );
}

function ModelTable({ choices, originals, labReport, selectedName, cfp, cfn, unit, prevalence, timings, onSelect }: {
  choices: FlightModelChoice[];
  originals: BinaryModel[];
  labReport: LabReport | null;
  selectedName: string;
  cfp: number;
  cfn: number;
  unit: string;
  prevalence: number;
  timings?: Record<string, number>;
  onSelect: (choice: FlightModelChoice) => void;
}) {
  const [sortKey, setSortKey] = useState<ComparisonKey>("cost_per_1000");
  const filterId = `flight-mc-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const columns = FLIGHT_COMPARISON_METRICS;
  const sortColumn = columns.find(([key]) => key === sortKey)!;
  const rows: FlightComparisonRow[] = choices.map(choice => {
    const lab = labReport?.models.find(candidate => candidate.name === choice.labName);
    const original = choice.originalIndex === undefined ? undefined : originals[choice.originalIndex];
    const base = flightModelFamily(choice) === "Baseline";
    const values = comparisonValues(original, lab, cfp, cfn, prevalence);
    const spark = Object.entries(timings ?? {}).find(([name]) => name.trim().toLowerCase() === `обучение · ${choice.name}`.toLowerCase())?.[1];
    const time = lab?.train_seconds;
    const originalTime = original?.train_seconds;
    let trainSource = "";
    if (!base) {
      if (comparisonFinite(time) && time >= 0) { values.train_sec = time; trainSource = "lab.json · train_seconds"; }
      else if (comparisonFinite(originalTime) && originalTime >= 0) { values.train_sec = originalTime; trainSource = "report.json · train_seconds"; }
      else if (comparisonFinite(spark) && spark >= 0) { values.train_sec = spark; trainSource = "report.json · этап Spark «Обучение»"; }
    }
    return { choice, source: lab ? "lab.json" : "report.json", values, base, trainSource };
  });
  const compare = (a: FlightComparisonRow, b: FlightComparisonRow) => {
    const x = a.values[sortKey], y = b.values[sortKey];
    if (!comparisonFinite(x)) return comparisonFinite(y) ? 1 : 0;
    if (!comparisonFinite(y)) return -1;
    return sortColumn[2] ? x - y : y - x;
  };
  const trained = rows.filter(r => !r.base).sort(compare);
  const baselines = rows.filter(r => r.base).sort(compare);
  const ordered = [...trained, ...baselines];
  const selected = rows.find(r => r.choice.name === selectedName);
  const baseCosts = baselines.map(r => r.values.cost_per_1000).filter(comparisonFinite);
  const bestBase = baseCosts.length ? Math.min(...baseCosts) : null;
  const costs = rows.map(r => r.values.cost_per_1000).filter(comparisonFinite);
  const costMin = costs.length ? Math.min(...costs) : 0;
  const costMax = costs.length ? Math.max(...costs) : 0;
  const delta = (r: FlightComparisonRow) => {
    const v = r.values.cost_per_1000;
    if (!comparisonFinite(v) || bestBase === null) return "—";
    if (r.base && v === bestBase) return "точка отсчёта";
    if (bestBase === 0) return "—";
    const d = (v - bestBase) / bestBase * 100;
    return `${d > 0 ? "+" : d < 0 ? "−" : ""}${Math.abs(d).toFixed(1)}%`;
  };
  const best: ComparisonValues = {};
  columns.forEach(([key, , lower]) => {
    const vals = trained.map(r => r.values[key]).filter(comparisonFinite);
    if (vals.length) best[key] = lower ? Math.min(...vals) : Math.max(...vals);
  });
  const pick = (r: FlightComparisonRow) => { if (r.choice.name !== selectedName) onSelect(r.choice); };
  return (
    <div id="flight-model-comparison" className="scroll-mt-24 min-w-0">
      <Card className="!p-4 space-y-3">
        <svg aria-hidden="true" style={{ position: "absolute", width: 0, height: 0 }}>
          <filter id={`${filterId}-1`} x="-100%" y="-100%" width="300%" height="300%"><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 9 0" /></filter>
          <filter id={`${filterId}-2`} x="-100%" y="-100%" width="300%" height="300%"><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 3 0" /></filter>
          <filter id={`${filterId}-3`} x="-100%" y="-100%" width="300%" height="300%"><feColorMatrix values="1 0 0.2 0 0  0 1 0.2 0 0  0 0 1 0.2 0  0 0 0 2 0" /></filter>
        </svg>
        <CardTitle>Сравнение всех моделей</CardTitle>
        <p className="text-xs text-slate-500">Оставленные модели и показатели страницы. Сохранённые тестовые результаты при зафиксированных порогах; стоимость пересчитывается по текущим ценам FP/FN ({unit}/1000). Для моделей без lab.json используются результаты report.json; выборки и пороги отдельных экспериментов могут различаться. «—» — нет данных. Выбор лучшей модели выполняется по validation, не по test.</p>
        <div className="mc-picker" role="group" aria-label="Выбор модели">
          {rows.filter(r => !r.base).map(r => <ComparisonSpinButton key={r.choice.name} row={r} active={r.choice.name === selectedName} onSelect={() => pick(r)} unit={unit} filterId={filterId} />)}
          {!!trained.length && !!baselines.length && <span className="mc-sep text-slate-500" aria-hidden="true" />}
          {rows.filter(r => r.base).map(r => <ComparisonSpinButton key={r.choice.name} row={r} active={r.choice.name === selectedName} onSelect={() => pick(r)} unit={unit} filterId={filterId} />)}
        </div>
        {selected && <div key={selectedName} className="mc-swap flex flex-wrap items-baseline gap-x-6 gap-y-1 border-t border-border pt-3 text-xs text-slate-500" aria-live="polite">
          <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">{selectedName}{selected.choice.is_best ? " ★" : ""}</span>
          <span>Cost / 1000 <b className="font-mono font-medium text-slate-800 dark:text-slate-100">{comparisonFormat(selected.values.cost_per_1000, "cost_per_1000", unit)}</b></span>
          <span>Δ к лучшему baseline <b className={`font-mono font-medium ${selected.base ? "text-slate-800 dark:text-slate-100" : "text-primary-500"}`}>{delta(selected)}</b></span>
          <span>AP <b className="font-mono font-medium text-slate-800 dark:text-slate-100">{comparisonFormat(selected.values.average_precision, "average_precision", unit)}</b></span>
          <span>Brier Skill Score <b className="font-mono font-medium text-slate-800 dark:text-slate-100">{comparisonFormat(selected.values.brier_skill_score, "brier_skill_score", unit)}</b></span>
          <span>Время обучения <b title={selected.trainSource || undefined} className="font-mono font-medium text-slate-800 dark:text-slate-100">{comparisonFormat(selected.values.train_sec, "train_sec", unit)}</b></span>
        </div>}
        <select aria-label="Сортировка моделей" className="rounded-lg border border-border bg-slate-500/5 px-3 py-2 text-xs text-slate-700 dark:text-slate-200 max-w-full" value={sortKey} onChange={e => setSortKey(e.target.value as ComparisonKey)}>
          {columns.map(([key, title]) => <option key={key} value={key}>{title}</option>)}
        </select>
        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-xs">
            <thead><tr><th className="text-left p-2 sticky left-0 z-10 bg-slate-100 dark:bg-slate-900">Модель</th>{columns.map(([key, title, lower]) => <th key={key} aria-sort={key === sortKey ? (lower ? "ascending" : "descending") : "none"} className={`p-2 whitespace-nowrap text-right ${key === sortKey ? "text-primary-500" : ""} ${key === "train_sec" ? "border-l border-border" : ""}`}>{title}{key === sortKey && <span aria-hidden="true">{lower ? " ↑" : " ↓"}</span>}</th>)}</tr></thead>
            <tbody>{ordered.map((r, i) => {
              const active = r.choice.name === selectedName;
              return <tr key={r.choice.name} onClick={() => pick(r)} className={`mc-row border-t border-border cursor-pointer ${r.base ? "is-base" : ""} ${active ? "is-sel bg-indigo-500/5" : "hover:bg-slate-500/5"} ${i === trained.length && trained.length ? "border-t-2" : ""}`}>
                <td className="p-2 whitespace-nowrap font-semibold sticky left-0 z-10 bg-slate-100 dark:bg-slate-900"><button type="button" aria-pressed={active} className={active ? "text-primary-500" : r.base ? "text-slate-500 hover:text-primary-500" : "hover:text-primary-500"} onClick={e => { e.stopPropagation(); pick(r); }}>{r.choice.name}{r.choice.is_best ? " ★" : ""}</button><span className="block text-[10px] font-normal text-slate-500">{r.source}</span></td>
                {columns.map(([key]) => {
                  const value = r.values[key];
                  const isBest = !r.base && comparisonFinite(value) && value === best[key];
                  const tone = isBest ? "text-primary-500 font-semibold" : r.base ? "text-slate-500" : "";
                  const width = comparisonFinite(value) && costMax > costMin ? 0.12 + 0.88 * (value - costMin) / (costMax - costMin) : 0.12;
                  return <td key={key} className={`p-2 font-mono text-right whitespace-nowrap ${tone} ${key === "train_sec" ? "border-l border-border" : ""}`} title={key === "cost_per_1000" && comparisonFinite(value) ? value.toFixed(4) : key === "train_sec" ? r.trainSource || undefined : undefined}>
                    {key === "cost_per_1000" && comparisonFinite(value) && <span className="mc-bar" aria-hidden="true"><i style={{ transform: `scaleX(${width})` }} /></span>}
                    {comparisonFormat(value, key, unit)}
                    {key === "cost_per_1000" && <span className="block text-[10px] font-normal text-slate-500">{delta(r)}</span>}
                  </td>;
                })}
              </tr>;
            })}</tbody>
          </table>
        </div>
        <p className="text-[11px] text-slate-500">Лучшие значения среди обученных моделей выделены; baseline не участвуют в выделении. Время обучения — из отчётов или этапа «Обучение» Spark; объём обучающей выборки может различаться. Baseline не обучаются.</p>
      </Card>
    </div>
  );
}

/* ---------- выбор семейства и обученной модели ---------- */
const FLIGHT_MODEL_FAMILIES = ["Baseline", "Линейные", "Деревья", "Бустинг", "Bayes", "Другие"] as const;
type FlightModelFamily = typeof FLIGHT_MODEL_FAMILIES[number];

type FlightModelChoice = {
  name: string;
  is_baseline?: boolean;
  is_best: boolean;
  originalIndex?: number;
  labName?: string;
};

// Both reports contain real trained models. Merge exact names only; never
// reuse an original model’s metrics for a different lab-only model.
function flightModelChoices(models: BinaryModel[], labReport: LabReport | null): FlightModelChoice[] {
  const choices = new Map<string, FlightModelChoice>();
  models.forEach((model, originalIndex) => {
    choices.set(model.name, { name: model.name, is_baseline: model.is_baseline,
      is_best: labReport?.best_model ? model.name === labReport.best_model : !!model.is_best, originalIndex });
  });
  labReport?.models.forEach((model) => {
    const existing = choices.get(model.name);
    choices.set(model.name, { ...existing, name: model.name, labName: model.name,
      is_best: model.name === labReport.best_model || !!existing?.is_best });
  });
  return Array.from(choices.values()).filter(isVisibleFlightModel);
}

function flightModelFamily(model: FlightModelChoice): FlightModelFamily {
  const name = model.name.toLowerCase();
  const compact = name.replace(/[^a-zа-яё0-9]/g, "");
  if (model.is_baseline || /baseline|dummy|trainprior|всегда/.test(compact)) return "Baseline";
  if (/logreg|logistic|elasticnet|linear|linearsvc|sgd/.test(compact)) return "Линейные";
  if (/gbt|gradientboost|gradboost|xgboost|lightgbm|catboost|adaboost|histgradient|boosting/.test(compact)) return "Бустинг";
  if (/decisiontree|randomforest|extratrees/.test(compact) || /^rf(?:\b|[ ·_-])/.test(name) || compact === "rf") return "Деревья";
  if (/bayes|gaussiannb|multinomialnb|bernoullinb|naivebayes/.test(compact) || compact === "nb") return "Bayes";
  return "Другие";
}

function isVisibleFlightModel(model: FlightModelChoice) {
  const family = flightModelFamily(model);
  return family !== "Bayes" &&
    !(family === "Baseline" && /^train\s+prior$/i.test(model.name.replace(/^Baseline\s*[·:–—-]\s*/i, "").trim())) &&
    !(family === "Деревья" && /^RF\s*[·:–—-]\s*balanced\s+sample\s+weights$/i.test(model.name.trim()));
}

function FlightModelSelector({ choices, selected, onSelect }: {
  choices: FlightModelChoice[];
  selected: FlightModelChoice;
  onSelect: (choice: FlightModelChoice) => void;
}) {
  const groups = FLIGHT_MODEL_FAMILIES.map((family) => ({
    family,
    items: choices.filter((model) => flightModelFamily(model) === family),
  })).filter(({ family, items }) => family !== "Bayes" && (family !== "Другие" || items.length > 0));
  const activeFamily = flightModelFamily(selected);
  const activeItems = groups.find(({ family }) => family === activeFamily)?.items ?? [];

  return (
    <div className="space-y-4" aria-label="Выбор модели Flight Delays">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Семейство моделей" className="flex w-full min-w-0 flex-wrap items-stretch gap-1 rounded-xl border border-border p-1 sm:w-auto sm:flex-[0_1_72%] sm:flex-nowrap">
          {groups.map(({ family, items }) => {
            const active = family === activeFamily;
            const best = items.some((model) => model.is_best);
            return (
              <button
                key={family}
                type="button"
                aria-pressed={active}
                disabled={!items.length}
                title={!items.length ? "В доступных отчётах нет обученных моделей этого семейства" : undefined}
                onClick={() => {
                  if (active || !items.length) return;
                  const next = items.find((model) => model.is_best) ?? items[0];
                  onSelect(next);
                }}
                className={`min-w-[5rem] flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400 ${
                  active
                    ? "bg-gradient-to-b from-indigo-400 to-indigo-600 text-white shadow-lg shadow-indigo-500/30"
                    : "text-slate-600 dark:text-slate-300 hover:bg-slate-500/10 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
                }`}
              >
                {family}{best && <span className="ml-1" aria-label="лучшая модель">★</span>}
              </button>
            );
          })}
        </div>
        <a
          href="#flight-model-comparison"
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-border px-4 py-3 text-sm font-semibold text-slate-600 transition-all hover:border-indigo-500/50 hover:text-indigo-500 dark:text-slate-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400"
        >
          <ArrowLeftRight size={18} aria-hidden="true" /> Сравнить
        </a>
      </div>
      <div role="group" aria-label={`Модели: ${activeFamily}`} className="flex flex-wrap gap-2">
        {activeItems.map((model) => (
          <button
            type="button"
            key={model.name}
            aria-pressed={model.name === selected.name}
            onClick={() => onSelect(model)}
            className={`rounded-full border px-5 py-2 text-sm font-medium transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400 ${
              model.name === selected.name
                ? "border-indigo-500 bg-gradient-to-b from-indigo-400 to-indigo-600 text-white shadow-lg shadow-indigo-500/30"
                : "border-border text-slate-600 hover:border-indigo-500/50 dark:text-slate-400"
            }`}
          >
            {activeFamily === "Baseline" ? model.name.replace(/^Baseline\s*[·:–—-]\s*/i, "") : model.name}
            {model.is_best && <span className="ml-1" aria-label="лучшая модель">★</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

/* Elastic Net, Decision Tree and GBT compact may be stored only in lab.json. Convert their
   own test evaluation to the original binary-report UI shape. No validation
   results or metrics of another model are substituted. */
function isElasticNet(name: string) {
  return /elasticnet/i.test(name.replace(/[^a-z0-9]/gi, ""));
}

function isDecisionTree(name: string) {
  return /^decisiontree$/i.test(name.replace(/[^a-z0-9]/gi, ""));
}

function isGbtCompact(name: string) {
  return /^gbtcompact$/i.test(name.replace(/[^a-z0-9]/gi, ""));
}

function flightTestModel(source: LabModel, best: string | null): BinaryModel | undefined {
  const test = source.test;
  const matrix = test.confusion_matrix;
  const curve = test.probability?.[1];
  const threshold = test.threshold;
  const validCount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
  if (!matrix || matrix.length !== 2 || matrix.some((row) => row.length !== 2 || !row.every(validCount)) ||
      !curve || typeof threshold !== "number" || !Number.isFinite(threshold)) return undefined;
  const [[tn, fp], [fn, tp]] = matrix;
  const grid = new Map<number, { threshold: number; tp: number; fp: number; fn: number; tn: number }>();
  for (const row of curve.thresholds ?? []) {
    const { threshold: t, tp, fp, fn, tn } = row;
    if (typeof t === "number" && Number.isFinite(t) && t >= 0 && t <= 1 &&
        validCount(tp) && validCount(fp) && validCount(fn) && validCount(tn)) {
      grid.set(t, { threshold: t, tp, fp, fn, tn });
    }
  }
  const rows = [...grid.values()].sort((a, b) => a.threshold - b.threshold);
  if (rows.length < 2) return undefined;
  const pr = (curve.curves ?? []).filter((row) => typeof row.recall === "number" && Number.isFinite(row.recall) && typeof row.precision === "number" && Number.isFinite(row.precision));
  const roc = (curve.curves ?? []).filter((row) => typeof row.fpr === "number" && Number.isFinite(row.fpr) && typeof row.tpr === "number" && Number.isFinite(row.tpr));
  const calibration = (test.calibration ?? []).filter((row) => typeof row.predicted === "number" && Number.isFinite(row.predicted) && typeof row.observed === "number" && Number.isFinite(row.observed));
  const ap = curve.average_precision ?? test.metrics.average_precision ?? NaN;
  const brier = test.metrics.brier_score ?? NaN;
  return {
    name: source.name, is_best: source.name === best, is_baseline: /^baseline/i.test(source.name),
    threshold, confusion_counts: { tn, fp, fn, tp },
    sweep: { thresholds: rows.map((r) => r.threshold), tp: rows.map((r) => r.tp), fp: rows.map((r) => r.fp), fn: rows.map((r) => r.fn), tn: rows.map((r) => r.tn) },
    curves: { pr: { recall: pr.map((r) => r.recall), precision: pr.map((r) => r.precision) }, roc: { fpr: roc.map((r) => r.fpr), tpr: roc.map((r) => r.tpr) } },
    calibration: { mean_pred: calibration.map((r) => r.predicted), obs_rate: calibration.map((r) => r.observed), n: calibration.map((r) => r.n ?? r.count ?? NaN) },
    ap, average_precision: ap, brier, brier_score: brier, roc_auc: curve.roc_auc ?? NaN,
    pr_auc: curve.pr_auc_trapezoid ?? NaN, metrics: test.metrics,
    train_seconds: source.train_seconds, feature_importance: source.feature_importance ?? [],
  } as unknown as BinaryModel;
}

/* ---------- страница ---------- */
export default function FlightDelaysPage() {
  const { report, error } = useReport<FlightsReport>(REPORT_SLUGS.flights);
  const lab = useScenarioLab();
  const [modelIdx, setModelIdx] = useState<number | null>(null);
  const [thresholdSelection, setThresholdSelection] = useState<{ name: string; value: number | null } | null>(null);
  const [costs, setCosts] = useState<{ fp: number; fn: number } | null>(null);

  if (error) return <div className="space-y-4"><ReportError message={error} /></div>;
  if (!report) return <ReportSkeleton />;

  const originalModels = report.models;
  const defaultIdx = Math.max(0, originalModels.findIndex((m) => m.is_best));
  const choices = flightModelChoices(originalModels, lab?.report ?? null);
  const fallback = choices.find((choice) => choice.originalIndex === (modelIdx ?? defaultIdx)) ?? choices[0];
  // Both the family selector and comparison table use the same context selection.
  const selected = choices.find((choice) => choice.labName && choice.labName === lab?.chosen) ?? fallback;
  const idx = selected.originalIndex ?? fallback.originalIndex ?? defaultIdx;
  const thr = thresholdSelection?.name === selected.name ? thresholdSelection.value : null;
  const setThr = (value: number | null) => setThresholdSelection({ name: selected.name, value });
  const selectChoice = (choice: FlightModelChoice) => {
    if (choice.originalIndex !== undefined) setModelIdx(choice.originalIndex);
    setThresholdSelection(null);
    lab?.choose(choice.labName ?? null);
  };
  const selector = <FlightModelSelector choices={choices} selected={selected} onSelect={selectChoice} />;
  const labOnly = selected.originalIndex === undefined
    ? lab?.report?.models.find((candidate) => candidate.name === selected.labName)
    : undefined;

  const elastic = isElasticNet(selected.name);
  const decisionTree = isDecisionTree(selected.name);
  const gbtCompact = isGbtCompact(selected.name);
  const useOriginalLayout = elastic || decisionTree || gbtCompact;
  const adaptedModel = useOriginalLayout && labOnly ? flightTestModel(labOnly, lab?.report?.best_model ?? null) : undefined;
  const allowedNames = choices.map(choice => choice.name);
  const models = adaptedModel
    ? (lab?.report?.models ?? []).filter(candidate => allowedNames.includes(candidate.name)).map((candidate) => flightTestModel(candidate, lab?.report?.best_model ?? null)).filter((candidate): candidate is BinaryModel => !!candidate)
    : originalModels.filter(candidate => allowedNames.includes(candidate.name));
  const model = adaptedModel ?? originalModels[idx];

  const def = report.meta.costs;
  const cfp = costs?.fp ?? def.fp;
  const cfn = costs?.fn ?? def.fn;
  const unit = def.unit;
  const comparison = <ModelTable choices={choices} originals={originalModels} labReport={lab?.report ?? null}
    selectedName={selected.name} cfp={cfp} cfn={cfn} unit={unit} prevalence={report.meta.target_stats.prevalence} timings={report.meta.spark.timings} onSelect={selectChoice} />;
  const flightView = { allowedNames };

  // Use the already existing lab components for models without report.json
  // data. Do not invent a threshold sweep, a cost, or feature statistics.
  if (labOnly && !adaptedModel) {
    return (
      <div className="space-y-6 min-w-0">
        <Card>
          <p className="text-xs uppercase text-slate-500">Flight Delays · lab.json</p>
          <h2 className="mt-2 text-2xl font-bold">{labOnly.name}</h2>
          <p className="mt-2 text-xs text-slate-500">
            Дополнительно обученная модель · сохранённые результаты отдельного эксперимента lab.json.
          </p>
          {useOriginalLayout && <p className="mt-2 text-xs text-amber-500">В тестовом отчёте отсутствует полный набор счётчиков, порогов или вероятностных кривых для калькулятора {gbtCompact ? "GBT" : decisionTree ? "RandomForest" : "LogReg"}. Ниже показаны все доступные результаты без подстановки данных другой модели.</p>}
        </Card>
        {selector}
        <AllMetrics labModel={labOnly} testOnly={elastic} />
        {comparison}
        <LabDashboard key={`flight_delays-${labOnly.name}`} task="flight_delays" heading="Flight Delays" initialModel={labOnly.name} embedded testOnly={elastic} flightView={flightView} />
      </div>
    );
  }
  const updateCosts = (patch: Partial<{ fp: number; fn: number }>) => {
    setCosts((current) => ({
      fp: current?.fp ?? def.fp,
      fn: current?.fn ?? def.fn,
      ...patch,
    }));
  };

  const counts = thr === null ? model.confusion_counts : countsAt(model.sweep, thr);
  const m = fullMetrics(counts);
  const brier = getBrier(model);
  const cost = costPer1000(counts, cfp, cfn);
  const n = report.meta.narrative;
  const datasetPrevalence = report.meta.target_stats.prevalence;
  const testTotal = model.confusion_counts.tp + model.confusion_counts.fp + model.confusion_counts.fn + model.confusion_counts.tn;
  const prevalence = adaptedModel && testTotal > 0 ? (model.confusion_counts.tp + model.confusion_counts.fn) / testTotal : datasetPrevalence;
  const bss = brierSkill(brier, prevalence);
  // Модельный состав рейсов при текущем пороге: predicted positive = TP + FP,
  // predicted negative = TN + FN. Это меняется и при смене модели, и при смене порога.
  const classifiedTotal = counts.tp + counts.fp + counts.fn + counts.tn;
  const predictedDelayCount = counts.tp + counts.fp;
  const delayShare = classifiedTotal > 0 ? predictedDelayCount / classifiedTotal : prevalence;
  const delayPct = delayShare * 100;
  const onTimePct = 100 - delayPct;
  const delayPer1000 = Math.round(delayShare * 1000);
  const onTimePer1000 = 1000 - delayPer1000;

  return (
    <div className="space-y-6">
      <HeroCard
        kicker={report.meta.title}
        title={model.name}
        badges={[
          ...(model.is_best ? [{ text: "best", tone: "success" as const }] : []),
          ...(model.is_baseline ? [{ text: "baseline", tone: "danger" as const }] : []),
        ]}
        value={`${fmtInt(cost)} ${unit}`}
        valueLabel="потери на 1000 рейсов"
        subtitle={adaptedModel ? `${model.name} — результаты test из lab.json; стоимость ошибок рассчитана по текущим ценам.` : report.meta.subtitle}
      />

      <div
        className="flex flex-wrap gap-2 text-xs text-slate-500"
        title={`Прогнозируемое распределение классов модели ${model.name} при пороге ${(thr ?? model.threshold).toFixed(3)}: задержка = TP + FP, вовремя = TN + FN.`}
      >
        <Badge>Flight-delays (Kaggle · BTS 2015)</Badge>
        <Badge>{fmtCompact(report.meta.n_samples)} рейсов</Badge>
        {adaptedModel ? <Badge>Test {fmtCompact(testTotal)} · lab.json</Badge> : <Badge>Train {fmtCompact(report.meta.n_train)} · Val {fmtCompact(report.meta.n_val)} · Test {fmtCompact(report.meta.n_test)}</Badge>}
        <Badge tone="warning">Задержка ≥15 мин: {delayPct.toFixed(1)}% · {delayPer1000} на 1000 рейсов</Badge>
        <Badge tone="success">Вовремя (&lt;15 мин): {onTimePct.toFixed(1)}% · {onTimePer1000} на 1000 рейсов</Badge>
        <Badge tone="info">{report.meta.n_features} признаков</Badge>
      </div>

      {selector}
      {adaptedModel && <p className="text-xs text-slate-500">Метрики и сравнение моделей — тестовая выборка lab.json. EDA и Spark ниже — общие сведения из исходного report.json.</p>}
      {lab && !lab.report && (
        <p className="text-xs text-slate-500">
          {lab.error ? <>Дополнительные модели пока недоступны ({lab.error}). <button type="button" className="text-primary-500 underline" onClick={lab.reload}>Повторить</button></> : "Загрузка дополнительных моделей…"}
        </p>
      )}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <MetricTile label="Sensitivity" value={fmtPct(m.sensitivity)} tone="text-emerald-500" sub="TP / (TP + FN) · доля пойманных задержек" hint="Sensitivity = Recall = TPR" />
        <MetricTile label="Precision" value={fmtPct(m.precision)} sub="TP / (TP + FP) · доля верных тревог" hint="Precision = PPV" />
        <MetricTile label="AP" value={fmtNum(getAp(model), 4)} sub="Формула: ∑ (Rₙ − Rₙ₋₁) · Pₙ" hint="Площадь под PR-кривой (Average Precision). Оценивает качество ранжирования независимо от порога" />
        <MetricTile label="Specificity" value={fmtPct(m.specificity)} tone="text-sky-500" sub="TN / (TN + FP) · доля верно отпущенных" hint="Specificity = TNR = 1 − FPR" />
        <MetricTile label="NPV" value={fmtPct(m.npv)} sub="TN / (TN + FN) · доля верных «вовремя»" hint="Negative Predictive Value" />
        <MetricTile label="MCC" value={fmtNum(m.mcc)} sub="Корреляция Мэтьюса, −1…1 · все 4 клетки" hint="Устойчив к дисбалансу классов" />
        <MetricTile label="Brier Score" value={fmtNum(brier, 4)} tone="text-amber-500" sub="Средний (p − y)² · ниже лучше" hint="Не зависит от порога; 0 — идеально" />
        <MetricTile label="F0.5 · задержка" value={fmtNum(m.f05)} sub="Положительный сценарий: «задержка» — целевой класс · вес precision выше recall" hint="β = 0.5, precision = Precision, recall = Sensitivity" />
        <MetricTile label="F2.0 · задержка" value={fmtNum(m.f2)} sub="Положительный сценарий: «задержка» — целевой класс · вес recall выше precision" hint="β = 2, precision = Precision, recall = Sensitivity" />
        <MetricTile label="Brier Skill Score" value={fmtNum(bss, 3)} tone={isNum(bss) && bss > 0 ? "text-emerald-500" : "text-rose-500"} sub="1 − Brier / no-skill · выше лучше, > 0 — лучше константы prevalence" hint="Не зависит от порога; 1 — идеально, 0 — как предсказание prevalence" />
        <MetricTile label="F0.5 · вовремя" value={fmtNum(m.f05Neg)} sub="Отрицательный сценарий: «вовремя» — целевой класс · вес NPV выше Specificity" hint="β = 0.5, precision = NPV, recall = Specificity" />
        <MetricTile label="F2.0 · вовремя" value={fmtNum(m.f2Neg)} sub="Отрицательный сценарий: «вовремя» — целевой класс · вес Specificity выше NPV" hint="β = 2, precision = NPV, recall = Specificity" />
      </div>

      {comparison}

      <div className="space-y-5 min-w-0">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 [&>*]:min-w-0">
        <CostExplorer
          model={model} models={models} cfp={cfp} cfn={cfn} unit={unit}
          setCfp={(v) => updateCosts({ fp: v })} setCfn={(v) => updateCosts({ fn: v })}
          thr={thr} onThr={setThr} defaults={def} onReset={() => setCosts(null)}
        />
        <BinaryConfusion counts={counts} posLabel="задержка" negLabel="вовремя" />
      </div>

      <FBetaThresholdCard
        model={model} thr={thr} onThr={setThr} counts={counts}
        posLabel="задержка" negLabel="вовремя" tunedLabel={adaptedModel ? "Сохранённый порог" : "Оптимум на валидации"}
      />

      <AveragePrecisionCard models={models} selectedName={model.name} prevalence={prevalence} />

      <BrierScoreCard models={models} selectedName={model.name} prevalence={prevalence} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 [&>*]:min-w-0">
        <RateBars title="Доля задержек по часу вылета" data={report.eda.by_hour} xKey="dep_hour" prevalence={datasetPrevalence} fmtX={(v) => `${v}`} />
        <RateBars title="Доля задержек по месяцам" data={report.eda.by_month} xKey="month" prevalence={datasetPrevalence} fmtX={(v) => MONTHS[Number(v) - 1] ?? String(v)} />
        <RateBars title="Доля задержек по авиакомпаниям" data={report.eda.by_airline} xKey="name" prevalence={datasetPrevalence} horizontal />
        <ImportanceCard items={model.feature_importance} />
      </div>
      {adaptedModel && labOnly ? (
        <LabDashboard key={`flight_delays-${labOnly.name}`} task="flight_delays" heading="Flight Delays" initialModel={labOnly.name} embedded testOnly={elastic} flightView={flightView} />
      ) : selected.labName ? (
        <LabDashboard key={`flight_delays-${selected.labName}`} task="flight_delays" heading="Flight Delays" initialModel={selected.labName} embedded flightView={flightView} />
      ) : null}
      </div>

      <SparkRunCard spark={report.meta.spark} />

      <NarrativeCard
        items={[
          { title: "Данные", text: n.context },
          { title: "Метрика", text: n.why_hero },
          { title: "Почему не accuracy", text: n.why_not_accuracy },
          { title: "AP и Brier", text: (n as unknown as Record<string, string | undefined>).why_ap_brier },
          { title: "Вывод", text: n.main_conclusion },
          { title: "Разбиение", text: report.meta.split_note },
        ]}
        rules={n.rules}
      />

    </div>
  );
}
