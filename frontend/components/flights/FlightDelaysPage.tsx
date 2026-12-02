"use client";
import { OriginalExtraGraphs } from "@/components/classification/ScenarioShell";
import { AllMetrics, OriginalMetrics, useScenarioLab } from "@/components/classification/ScenarioLabContext";
import { LabDashboard } from "@/components/classification/LabDashboard";
import type { Report as LabReport } from "@/components/classification/labTypes";
import { useMemo, useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, ReferenceLine,
  LineChart, Line, CartesianGrid,
} from "@/components/classification/charts/ScenarioCharts";
import { Card } from "@/components/ui/Card";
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
function ModelTable({
  models, selectedName, cfp, cfn, unit, onSelect,
}: {
  models: BinaryModel[];
  selectedName: string;
  cfp: number;
  cfn: number;
  unit: string;
  onSelect: (name: string) => void;
}) {
  const rows = [...models].sort(
    (a, b) =>
      Number(a.is_baseline) - Number(b.is_baseline) ||
      costPer1000(a.confusion_counts, cfp, cfn) - costPer1000(b.confusion_counts, cfp, cfn)
  );
  return (
    <Card>
      <SectionTitle>Модели · цена на тесте при их порогах</SectionTitle>
      <div className="mt-4 overflow-x-auto scrollbar-thin">
        <table className="w-full text-sm whitespace-nowrap">
          <thead className="text-xs text-slate-500 border-b border-border">
            <tr>
              <th className="text-left py-2">Model</th>
              <th className="text-right">Порог</th>
              <th className="text-right">{unit}/1000</th>
              <th className="text-right px-2">Sensitivity</th>
              <th className="text-right px-2">Specificity</th>
              <th className="text-right px-2">Precision</th>
              <th className="text-right px-2">NPV</th>
              <th className="text-right px-2">MCC</th>
              <th className="text-right px-2">AP</th>
              <th className="text-right px-2">Brier</th>
              <th className="text-right">Train</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => {
              const c = costPer1000(m.confusion_counts, cfp, cfn);
              const d = fullMetrics(m.confusion_counts);
              const active = m.name === selectedName;
              return (
                <tr
                  key={m.name}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelect(m.name)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelect(m.name);
                    }
                  }}
                  className={`border-b border-border/50 cursor-pointer transition-colors hover:bg-indigo-500/[0.07] ${active ? "bg-indigo-500/5" : ""}`}
                >
                  <td className="py-2">
                    {m.name}
                    {m.is_baseline && <Badge tone="danger" className="ml-2">baseline</Badge>}
                    {active && <Badge tone="info" className="ml-2">selected</Badge>}
                  </td>
                  <td className="text-right font-mono">{m.threshold.toFixed(3)}</td>
                  <td className="text-right font-mono font-bold">{fmtInt(c)}</td>
                  <td className="text-right font-mono px-2">{fmtPct(d.sensitivity)}</td>
                  <td className="text-right font-mono px-2">{fmtPct(d.specificity)}</td>
                  <td className="text-right font-mono px-2">{fmtPct(d.precision)}</td>
                  <td className="text-right font-mono px-2">{fmtPct(d.npv)}</td>
                  <td className="text-right font-mono px-2">{fmtNum(d.mcc)}</td>
                  <td className="text-right font-mono px-2">{fmtNum(getAp(m), 4)}</td>
                  <td className="text-right font-mono px-2">{fmtNum(getBrier(m), 4)}</td>
                  <td className="text-right font-mono text-slate-500">{isNum(m.train_seconds) ? `${m.train_seconds.toFixed(0)} с` : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-slate-500 mt-2">
        Клик по строке — переключить модель в шапке страницы, метриках и графиках.
      </p>
    </Card>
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
  return Array.from(choices.values());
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

function FlightModelSelector({ choices, selected, onSelect }: {
  choices: FlightModelChoice[];
  selected: FlightModelChoice;
  onSelect: (choice: FlightModelChoice) => void;
}) {
  const groups = FLIGHT_MODEL_FAMILIES.map((family) => ({
    family,
    items: choices.filter((model) =>
      flightModelFamily(model) === family &&
      !(family === "Baseline" && /^train\s+prior$/i.test(model.name.replace(/^Baseline\s*[·:–—-]\s*/i, "").trim()))
    ),
  })).filter(({ family, items }) => family !== "Другие" || items.length > 0);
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

/* ---------- страница ---------- */
export default function FlightDelaysPage() {
  const { report, error } = useReport<FlightsReport>(REPORT_SLUGS.flights);
  const lab = useScenarioLab();
  const [modelIdx, setModelIdx] = useState<number | null>(null);
  const [thresholdSelection, setThresholdSelection] = useState<{ name: string; value: number | null } | null>(null);
  const [costs, setCosts] = useState<{ fp: number; fn: number } | null>(null);

  if (error) return <div className="space-y-4"><ReportError message={error} /></div>;
  if (!report) return <ReportSkeleton />;

  const models = report.models;
  const defaultIdx = Math.max(0, models.findIndex((m) => m.is_best));
  const choices = flightModelChoices(models, lab?.report ?? null);
  const fallback = choices.find((choice) => choice.originalIndex === (modelIdx ?? defaultIdx)) ?? choices[0];
  // The comparison table in LabDashboard uses the same context selection.
  const selected = choices.find((choice) => choice.labName && choice.labName === lab?.chosen) ?? fallback;
  const idx = selected.originalIndex ?? modelIdx ?? defaultIdx;
  const model = models[idx];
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

  // Use the already existing lab components for models without report.json
  // data. Do not invent a threshold sweep, a cost, or feature statistics.
  if (labOnly) {
    return (
      <div className="space-y-6">
        <Card>
          <p className="text-xs uppercase text-slate-500">Flight Delays · lab.json</p>
          <h2 className="mt-2 text-2xl font-bold">{labOnly.name}</h2>
          <p className="mt-2 text-xs text-slate-500">
            Дополнительно обученная модель · сохранённые результаты отдельного эксперимента lab.json.
          </p>
        </Card>
        {selector}
        <AllMetrics labModel={labOnly} />
        <div id="flight-model-comparison" className="scroll-mt-24">
          <LabDashboard key={`flight_delays-${labOnly.name}`} task="flight_delays" heading="Flight Delays" initialModel={labOnly.name} embedded />
        </div>
      </div>
    );
  }
  const def = report.meta.costs;
  const cfp = costs?.fp ?? def.fp;
  const cfn = costs?.fn ?? def.fn;
  const unit = def.unit;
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
  const prevalence = report.meta.target_stats.prevalence;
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

  const select = (i: number) => {
    const choice = choices.find((candidate) => candidate.originalIndex === i);
    if (choice) selectChoice(choice);
  };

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
        subtitle={report.meta.subtitle}
      />

      <div
        className="flex flex-wrap gap-2 text-xs text-slate-500"
        title={`Прогнозируемое распределение классов модели ${model.name} при пороге ${(thr ?? model.threshold).toFixed(3)}: задержка = TP + FP, вовремя = TN + FN.`}
      >
        <Badge>Flight-delays (Kaggle · BTS 2015)</Badge>
        <Badge>{fmtCompact(report.meta.n_samples)} рейсов</Badge>
        <Badge>Train {fmtCompact(report.meta.n_train)} · Val {fmtCompact(report.meta.n_val)} · Test {fmtCompact(report.meta.n_test)}</Badge>
        <Badge tone="warning">Задержка ≥15 мин: {delayPct.toFixed(1)}% · {delayPer1000} на 1000 рейсов</Badge>
        <Badge tone="success">Вовремя (&lt;15 мин): {onTimePct.toFixed(1)}% · {onTimePer1000} на 1000 рейсов</Badge>
        <Badge tone="info">{report.meta.n_features} признаков</Badge>
      </div>

      {selector}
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
      <p className="text-[11px] text-slate-500 -mt-3">
        Sensitivity, Specificity, Precision, NPV, MCC и F0.5 / F2.0 (для «задержки» и «вовремя») — при пороге {(thr ?? model.threshold).toFixed(3)}; AP, Brier Score и Brier Skill Score от порога не зависят.
      </p>

      <div className="grid lg:grid-cols-2 gap-5">
        <CostExplorer
          model={model} models={models} cfp={cfp} cfn={cfn} unit={unit}
          setCfp={(v) => updateCosts({ fp: v })} setCfn={(v) => updateCosts({ fn: v })}
          thr={thr} onThr={setThr} defaults={def} onReset={() => setCosts(null)}
        />
        <BinaryConfusion counts={counts} posLabel="задержка" negLabel="вовремя" />
      </div>

      <FBetaThresholdCard
        model={model} thr={thr} onThr={setThr} counts={counts}
        posLabel="задержка" negLabel="вовремя" tunedLabel="Оптимум на валидации"
      />

      <AveragePrecisionCard models={models} selectedName={model.name} prevalence={prevalence} />

      <BrierScoreCard models={models} selectedName={model.name} prevalence={prevalence} />

      <div className="grid lg:grid-cols-2 gap-5">
        <RateBars title="Доля задержек по часу вылета" data={report.eda.by_hour} xKey="dep_hour" prevalence={prevalence} fmtX={(v) => `${v}`} />
        <RateBars title="Доля задержек по месяцам" data={report.eda.by_month} xKey="month" prevalence={prevalence} fmtX={(v) => MONTHS[Number(v) - 1] ?? String(v)} />
      </div>
      <RateBars title="Доля задержек по авиакомпаниям" data={report.eda.by_airline} xKey="name" prevalence={prevalence} horizontal />

      <ImportanceCard items={model.feature_importance} />
      <div id="flight-model-comparison" className="scroll-mt-24">
        <ModelTable
          models={models}
          selectedName={model.name}
          cfp={cfp}
          cfn={cfn}
          unit={unit}
          onSelect={(name) => {
            const i = models.findIndex((mm) => mm.name === name);
            if (i >= 0) select(i);
          }}
        />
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
      <OriginalExtraGraphs task="flight_delays" heading="Flight Delays" name={model.name}>
        <OriginalMetrics
          originalModel={model as unknown as Record<string, unknown>}
          name={model.name}
          values={{
            ...m,
            ...counts,
            threshold: thr ?? model.threshold,
            average_precision: getAp(model),
            brier_score: brier,
            brier_skill_score: bss,
            cost_per_1000: cost,
            roc_auc: model.roc_auc,
            pr_auc: model.pr_auc,
          }}
        />
      </OriginalExtraGraphs>
    </div>
  );
}
