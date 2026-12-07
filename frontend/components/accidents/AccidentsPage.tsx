"use client";
import { useId, useMemo, useState, lazy, Suspense } from "react";
import { useScenarioLab } from "@/components/classification/ScenarioLabContext";
import type { Curve, Model, Point, Report } from "@/components/classification/labTypes";
import { Bars, Lines } from "@/components/classification/charts/LabCharts";
import { LazyPlot } from "@/components/classification/charts/LazyPlot";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, Legend, CartesianGrid, LineChart, Line } from "@/components/classification/charts/ScenarioCharts";
import { Card, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import type { MapData } from "./AccidentGeoMap";
const AccidentGeoMap = lazy(() => import("./AccidentGeoMap"));
import { DatasetSplit, reportSplit } from "@/components/classification/DatasetSplit";
import { HeroCard, MetricTile, NarrativeCard, SparkRunCard, SectionTitle, ReportError, ReportSkeleton } from "@/components/classification/original/reportUi";
import { type AccidentsReport, fmtPct, fmtInt, fmtCompact } from "@/lib/data/reports";

const GRID = "grid grid-cols-1 lg:grid-cols-2 gap-5 [&>*]:min-w-0";
const SELECT = "rounded-lg border border-border bg-bg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 max-w-full [color-scheme:light] dark:[color-scheme:dark]";
const CLASS_COLORS: Record<string, string> = { S1: "#34d399", S2: "#0ea5e9", S3: "#f59e0b", S4: "#f43f5e" };
const colorOf = (c: string) => CLASS_COLORS[c] ?? "#6366f1";
const FAMILIES = ["Baseline", "Линейные", "Деревья", "Бустинг", "SVM", "KNN", "Bayes", "LDA / QDA", "Нейросети", "Другие"] as const;
type Family = typeof FAMILIES[number];
function family(name: string): Family {
  const n = name.toLowerCase();
  if (/baseline|dummy|majority|constant|всегда|случайн|^prior$/.test(n)) return "Baseline";
  if (/boost|xgb|lightgbm|catboost|\bgbt\b|\bhgb\b/.test(n)) return "Бустинг";
  if (/forest|tree|дерев|\brf\b|\bdt\b/.test(n)) return "Деревья";
  if (/logreg|logistic|elastic|ridge|perceptron|\bsgd\b|логист|ordinal/.test(n)) return "Линейные";
  if (/svm|svc|support vector/.test(n)) return "SVM";
  if (/k[ -]*nn|neighbor|neighbour|сосед/.test(n)) return "KNN";
  if (/bayes|\bgnb\b|\bnb\b/.test(n)) return "Bayes";
  if (/discriminant|\blda\b|\bqda\b/.test(n)) return "LDA / QDA";
  if (/mlp|neural|нейро/.test(n)) return "Нейросети";
  return "Другие";
}
type Values = Record<string, number | undefined>;
type Run = { id: string; name: string; source: "lab.json"; family: Family; best: boolean; baseline: boolean; values: Values; classes: string[]; matrix: number[][]; perClass: { name: string; precision: number | null; recall: number | null; f1: number | null }[]; importance: { name: string; value: number }[]; lab?: Model };
type Column = { key: string; label: string; lower?: boolean; pct?: boolean };
const COLUMNS: Column[] = [
  { key: "f1_macro", label: "Macro F1" },
  { key: "mcc", label: "MCC" },
  { key: "balanced_accuracy", label: "Balanced Accuracy", pct: true },
  { key: "accuracy", label: "Accuracy", pct: true },
  { key: "f1_weighted", label: "Weighted F1" },
  { key: "precision_macro", label: "Precision macro" },
  { key: "qwk", label: "QWK" },
  { key: "roc_auc_ovr_macro", label: "ROC-AUC macro" },
  { key: "average_precision_macro", label: "AP macro" },
  { key: "train_seconds", label: "Время обучения", lower: true },
];
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const fmt = (v: unknown, digits = 4) => finite(v) ? v.toFixed(digits) : "—";
const num = (v: unknown) => finite(v) ? v : null;
function pick(raw: Record<string, unknown>, ...keys: string[]): number | undefined {
  for (const k of keys) if (finite(raw[k])) return raw[k] as number;
  return undefined;
}
function display(c: Column, v: unknown) {
  if (!finite(v)) return "—";
  if (c.pct) return `${(100 * v).toFixed(2)}%`;
  if (c.key === "train_seconds") {
    if (v >= 60) { const s = Math.round(v); return `${Math.floor(s / 60)} мин ${s % 60} с`; }
    return `${Number(v.toFixed(2))} с`;
  }
  return fmt(v);
}
function metricValues(raw: Record<string, unknown>, seconds: unknown): Values {
  return {
    f1_macro: pick(raw, "f1_macro"), mcc: pick(raw, "mcc"),
    balanced_accuracy: pick(raw, "balanced_accuracy"), accuracy: pick(raw, "accuracy"),
    f1_weighted: pick(raw, "f1_weighted"), precision_macro: pick(raw, "precision_macro"),
    qwk: pick(raw, "qwk", "quadratic_weighted_kappa"),
    roc_auc_ovr_macro: pick(raw, "roc_auc_ovr_macro"),
    average_precision_macro: pick(raw, "average_precision_macro"),
    train_seconds: finite(seconds) ? seconds : undefined,
  };
}
// Single authoritative artifact; no fallback to a separate experiment.
type AccidentEnvelope = Pick<AccidentsReport, "meta" | "eda"> & { map_data?: MapData };
type AccidentLab = Report & { experiment_id?: string; accidents?: AccidentEnvelope };
function accidentEnvelope(lab: AccidentLab | null | undefined): AccidentEnvelope | null {
  const data = lab?.accidents;
  if (!lab || !data?.meta || !data.eda || !lab.experiment_id) return null;
  const meta = data.meta as typeof data.meta & { experiment_id?: string };
  return meta.experiment_id === lab.experiment_id && Array.isArray(meta.classes) && meta.classes.join("|") === lab.classes.join("|") ? data : null;
}
function makeRuns(lab: Report): Run[] {
  return lab.models.map(m => {
    const classes = lab.classes;
    const perClass = classes.map((name, i) => ({ name, precision: num(m.test.per_class?.[i]?.precision), recall: num(m.test.per_class?.[i]?.recall), f1: num(m.test.per_class?.[i]?.f1) }));
    const values = metricValues(m.test.metrics, m.train_seconds);
    perClass.forEach(c => { values[`recall:${c.name}`] = c.recall ?? undefined; });
    const baseline = (m as Model & { is_baseline?: boolean }).is_baseline ?? family(m.name) === "Baseline";
    return { id: `lab:${m.name}`, name: m.name, source: "lab.json", family: baseline ? "Baseline" : family(m.name), best: m.name === lab.best_model, baseline, values, classes, matrix: m.test.confusion_matrix ?? [], perClass, importance: m.feature_importance ?? [], lab: m };
  });
}
function FamilyPicker({ runs, current, onSelect }: { runs: Run[]; current: Run; onSelect: (r: Run) => void }) {
  const available = FAMILIES.filter(f => runs.some(r=>r.family===f));
  const best = runs.find(r=>r.best);
  return <div className="space-y-3">
    <div className="flex flex-wrap gap-3 items-center">
      <div role="group" aria-label="Семейство моделей US Accidents" className="flex flex-wrap flex-1 gap-1 rounded-xl border border-border p-1 min-w-0">
        {available.map(f=><button key={f} type="button" aria-pressed={current.family===f} onClick={()=>{if(current.family!==f){const next=best?.family===f?best:runs.find(r=>r.family===f);if(next)onSelect(next);}}} className={`min-w-[5rem] flex-1 rounded-lg px-3 py-2 text-xs font-semibold transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400 ${current.family===f?"bg-gradient-to-b from-indigo-400 to-indigo-600 text-white shadow-lg shadow-indigo-500/30":"hover:bg-slate-500/10"}`}>{f}{best?.family===f?" ★":""}</button>)}
      </div>
      <a href="#accidents-comparison" className="rounded-xl border border-border px-4 py-2 text-sm font-medium hover:border-primary-500/50">Сравнить</a>
    </div>
    <div role="group" aria-label="Выбор модели US Accidents" className="flex flex-wrap gap-2">
      {runs.filter(r=>r.family===current.family).map(r=><button key={r.id} type="button" aria-pressed={r.id===current.id} onClick={()=>onSelect(r)} className={`rounded-full border px-5 py-2 text-sm font-medium transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400 ${r.id===current.id?"border-indigo-500 bg-gradient-to-b from-indigo-400 to-indigo-600 text-white shadow-lg shadow-indigo-500/30":"border-border hover:border-indigo-500/50"}`}>{r.name}{r.best?" ★":""}{runs.some(other=>other.id!==r.id&&other.name===r.name)&&<span className="ml-2 text-[10px] opacity-80">{r.source}</span>}</button>)}
    </div>
  </div>;
}
function AccidentModelButton({ run, active, onSelect, filterId }: { run: Run; active: boolean; onSelect: () => void; filterId: string }) {
  return <button type="button" aria-pressed={active} className="mc-btn" onClick={onSelect}>
    <span aria-hidden="true" className="mc-spin mc-spin-blur" style={{ filter: `blur(2em) url(#${filterId}-1)` }} />
    <span aria-hidden="true" className="mc-spin mc-spin-intense" style={{ filter: `blur(.25em) url(#${filterId}-2)` }} />
    <span className="mc-border"><span aria-hidden="true" className="mc-spin mc-spin-inside" style={{ filter: `blur(2px) url(#${filterId}-3)` }} /><span className="mc-face"><b>{run.name}{run.best ? " ★" : ""}</b><small>{run.source}</small></span></span>
  </button>;
}
function Comparison({ runs, current, onSelect, rare }: { runs: Run[]; current: Run; onSelect: (r: Run) => void; rare: string[] }) {
  const [sort, setSort] = useState("f1_macro");
  const filterId = `accidents-mc-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const columns: Column[] = [...COLUMNS.filter(c=>c.key!=="train_seconds"), ...rare.map(c=>({key:`recall:${c}`,label:`Recall ${c}`,pct:true})), COLUMNS[COLUMNS.length-1]];
  const column = columns.find(c=>c.key===sort)??columns[0];
  const sorted = [...runs].sort((a,b)=>{
    if(a.baseline!==b.baseline)return a.baseline?1:-1;
    if(!column)return a.name.localeCompare(b.name);
    const x=a.values[column.key], y=b.values[column.key];
    if(!finite(x))return finite(y)?1:0;
    if(!finite(y))return -1;
    return column.lower?x-y:y-x;
  });
  return <Card id="accidents-comparison" className="mc-comparison !p-4 space-y-3 scroll-mt-24">
    <svg aria-hidden="true" style={{position:"absolute",width:0,height:0}}>
      <filter id={`${filterId}-1`} x="-100%" y="-100%" width="300%" height="300%"><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 9 0" /></filter>
      <filter id={`${filterId}-2`} x="-100%" y="-100%" width="300%" height="300%"><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 3 0" /></filter>
      <filter id={`${filterId}-3`} x="-100%" y="-100%" width="300%" height="300%"><feColorMatrix values="1 0 0.2 0 0  0 1 0.2 0 0  0 0 1 0.2 0  0 0 0 2 0" /></filter>
    </svg>
    <CardTitle>Сравнение всех моделей</CardTitle>
    <p className="text-[11px] text-slate-500">Единый эксперимент: ★ — выбор по validation, итоговые метрики по независимой тестовой выборке. ROC-AUC и AP macro — OvR по 1000 бинам. «—» — показатель ещё не рассчитан; обновите отчёт запуском ноутбука.</p>
    {column&&<select aria-label="Сортировка моделей" value={column.key} onChange={e=>setSort(e.target.value)} className="mc-sort rounded-lg border border-border px-3 py-2 text-xs max-w-full">{columns.map(c=><option key={c.key} value={c.key}>{c.label}</option>)}</select>}
    <div className="mc-table-wrap"><table className="mc-table w-full" role="table" aria-label="Сравнение всех моделей US Accidents">
      <colgroup><col className="mc-col-model"/>{columns.map(c=><col key={c.key} className={c.key==="train_seconds"?"mc-col-time":undefined}/>)}</colgroup>
      <thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader" className="mc-model-cell text-left">Модель</th>{columns.map(c=><th key={c.key} scope="col" role="columnheader" aria-sort={column?.key===c.key?(c.lower?"ascending":"descending"):"none"} className="text-right">{c.label}{column?.key===c.key?(c.lower?" ↑":" ↓"):""}</th>)}</tr></thead>
      <tbody role="rowgroup">{sorted.map((r,i)=><tr key={r.id} role="row" className={`border-t border-border ${r.baseline&&i>0&&!sorted[i-1].baseline?"border-t-2":""}`}><td role="cell" className="mc-model-cell font-semibold"><AccidentModelButton run={r} active={r.id===current.id} onSelect={()=>onSelect(r)} filterId={filterId}/></td>{columns.map(c=><td role="cell" key={c.key} data-label={c.label} className="font-mono text-right tabular-nums"><span className="mc-value">{display(c,r.values[c.key])}</span></td>)}</tr>)}</tbody>
    </table></div>
  </Card>;
}
/* ---------- confusion K×K ---------- */
function ConfusionCard({ cm, classes }: { cm: number[][]; classes: string[] }) {
  const [mode, setMode] = useState<"pct" | "count">("pct");
  return (
    <Card>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <SectionTitle>Где модель перепутала классы</SectionTitle>
        <div className="flex gap-1 p-1 rounded-lg border border-border">
          {(["pct", "count"] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={`px-3 py-1 rounded-md text-xs ${mode === m ? "bg-indigo-500 text-white" : "text-slate-500"}`}
            >
              {m === "pct" ? "% по строке" : "штуки"}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-4 overflow-x-auto scrollbar-thin">
        <table className="mx-auto text-sm border-separate border-spacing-1">
          <thead>
            <tr>
              <th />
              <th colSpan={classes.length} className="text-[11px] uppercase tracking-wide text-slate-500 pb-1">ответ модели</th>
            </tr>
            <tr>
              <th />
              {classes.map((c) => <th key={c} className="text-xs text-slate-500 font-semibold px-2">{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {cm.map((row, i) => {
              const total = row.reduce((s, v) => s + v, 0) || 1;
              return (
                <tr key={i}>
                  <th className="text-xs text-slate-500 font-semibold pr-2 text-right">{i === 0 && <span className="block text-[10px] uppercase tracking-wide mb-1">реальный класс</span>}{classes[i]}</th>
                  {row.map((v, j) => {
                    const frac = v / total;
                    return (
                      <td
                        key={j}
                        className={`w-24 h-14 text-center rounded-lg ${i === j ? "ring-1 ring-indigo-500/60" : ""}`}
                        style={{ background: `rgba(99,102,241,${Math.min(0.85, 0.06 + frac * 0.8)})` }}
                        title={`${classes[i]} → ${classes[j]}: ${fmtInt(v)} (${(frac * 100).toFixed(2)}%)`}
                      >
                        <span className="font-bold text-slate-900 dark:text-white">
                          {mode === "pct" ? `${(frac * 100).toFixed(1)}%` : fmtCompact(v)}
                        </span>
                        {mode === "pct" && <span className="block text-[10px] text-slate-600 dark:text-slate-300">{fmtCompact(v)}</span>}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-slate-500 mt-3">
        Строки — фактические классы, столбцы — прогноз. Проценты рассчитаны внутри каждого фактического класса.
      </p>
    </Card>
  );
}

/* ---------- карта выборки ---------- */
function AccidentMap({ meta }: { meta?: MapData }) {
  return <Card>
    <SectionTitle>Карта аварий США по реальной тяжести</SectionTitle>
    {meta ? <><p className="text-xs text-slate-500 mt-2">Показаны реальные аварии из всей тестовой части, по их фактическому классу S1–S4. Ответ модели ({meta.model}) доступен в карточке аварии; он не влияет на цвет метки.</p><LazyPlot height={460} label="карту" render={() => <Suspense fallback={<p className="text-xs text-slate-500">Загрузка карты…</p>}><AccidentGeoMap meta={meta} /></Suspense>} /></> : <p className="mt-3 text-sm text-slate-500">Для полной карты необходимо выполнить обновлённый ноутбук 04_accident_severity_multiclass.ipynb.</p>}
  </Card>;
}

/* ---------- EDA ---------- */
function EdaBlock({ eda, classes }: { eda: AccidentsReport["eda"]; classes: string[] }) {
  const yearData = eda.by_year.map((y) => ({ ...y, year: String(y.year) }));
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 [&>*]:min-w-0">
      <Card>
        <SectionTitle>Баланс классов (лог-шкала)</SectionTitle>
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={eda.class_distribution}>
            <XAxis dataKey="class" tick={{ fontSize: 12 }} />
            <YAxis scale="log" domain={[1, "auto"]} allowDataOverflow tick={{ fontSize: 11 }} width={52} tickFormatter={(v: number) => fmtCompact(v)} />
            <Tooltip
              contentStyle={{ fontSize: 12, borderRadius: 12 }}
              formatter={(v: number, _n: string, p: { payload?: { share: number; desc: string } }) => [`${fmtInt(v)} (${fmtPct(p.payload?.share, 2)})`, p.payload?.desc ?? ""]}
            />
            <Bar dataKey="n" radius={[8, 8, 0, 0]}>
              {eda.class_distribution.map((d) => <Cell key={d.class} fill={colorOf(d.class)} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </Card>

      <Card>
        <SectionTitle>Доли классов по годам — сдвиг состава данных</SectionTitle>
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={yearData}>
            <XAxis dataKey="year" tick={{ fontSize: 11 }} />
            <YAxis domain={[0, 1]} tick={{ fontSize: 11 }} width={34} tickFormatter={(v: number) => `${Math.round(v * 100)}%`} />
            <Tooltip contentStyle={{ fontSize: 12, borderRadius: 12 }} formatter={(v: number) => fmtPct(v, 1)} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
            {classes.map((c) => <Bar key={c} dataKey={c} stackId="y" fill={colorOf(c)} />)}
          </BarChart>
        </ResponsiveContainer>
        <p className="text-[11px] text-slate-500">Поэтому year не используется как признак, а оценка — «внутри распределения».</p>
      </Card>

      <Card>
        <SectionTitle>Доля тяжёлых (S3+S4) по часу суток</SectionTitle>
        <ResponsiveContainer width="100%" height={240}>
          <LineChart data={eda.by_hour}>
            <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
            <XAxis dataKey="hour" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} width={40} tickFormatter={(v: number) => `${Math.round(v * 100)}%`} />
            <Tooltip contentStyle={{ fontSize: 12, borderRadius: 12 }} formatter={(v: number) => fmtPct(v, 1)} labelFormatter={(l) => `${l}:00`} />
            <Line type="monotone" dataKey="s34" name="S3+S4" stroke="#8b5cf6" strokeWidth={2.5} dot={{ r: 2 }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </Card>

      <Card>
        <SectionTitle>Доля тяжёлых по штатам (топ по числу аварий)</SectionTitle>
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={eda.by_state}>
            <XAxis dataKey="state" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} width={40} tickFormatter={(v: number) => `${Math.round(v * 100)}%`} />
            <Tooltip contentStyle={{ fontSize: 12, borderRadius: 12 }} formatter={(v: number, k: string, p: { payload?: { n: number } }) => [`${fmtPct(v, 1)} · ${fmtCompact(p.payload?.n)} аварий`, "S3+S4"]} />
            <Bar dataKey="s34" fill="#6366f1" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </Card>
    </div>
  );
}

// Derived from the selected model's test confusion matrix (rows = actual, columns = predicted).
function severityChartData(cm: number[][], classes: string[]) {
  const size = classes.length;
  if (size !== 4 || new Set(classes).size !== size || !classes.every(c => /^S[1-4]$/.test(c)) ||
      cm.length !== size || !cm.every(row => Array.isArray(row) && row.length === size && row.every(v => finite(v) && v >= 0))) return null;
  const supports = cm.map(row => row.reduce((sum, v) => sum + v, 0));
  const total = supports.reduce((sum, v) => sum + v, 0);
  if (!finite(total) || total <= 0) return null;
  const pct = (n: number, denominator: number) => denominator > 0 ? 100 * n / denominator : null;
  const ordered = classes.map((name, i) => ({ name, i, severity: Number(name.slice(1)) })).sort((a,b) => a.severity - b.severity);
  const distribution = ordered.map(({name,i}) => ({ name,
    actual: pct(supports[i], total), predicted: pct(cm.reduce((sum,row) => sum + row[i], 0), total),
  }));
  const direction = ordered.map(({name,i,severity}) => ({ name,
    under: pct(cm[i].reduce((sum,v,j) => sum + (Number(classes[j].slice(1)) < severity ? v : 0), 0), supports[i]),
    over: pct(cm[i].reduce((sum,v,j) => sum + (Number(classes[j].slice(1)) > severity ? v : 0), 0), supports[i]),
  }));
  return { distribution, direction };
}
function SeverityCharts({ run }: { run: Run }) {
  const data = severityChartData(run.matrix, run.classes);
  if (!data) return null;
  const percent = (v: number) => finite(v) ? `${v.toFixed(2)}%` : "—";
  return <div className={GRID}>
    <Card>
      <SectionTitle>Фактические и прогнозируемые классы</SectionTitle>
      <ResponsiveContainer width="100%" height={300}>
        <BarChart data={data.distribution}>
          <XAxis dataKey="name" tick={{fontSize:12}}/><YAxis domain={[0,100]} unit="%" tick={{fontSize:11}} width={44}/>
          <Tooltip formatter={percent}/><Legend wrapperStyle={{fontSize:11}}/>
          <Bar dataKey="actual" name="Факт" fill="#6366f1" radius={[6,6,0,0]}/>
          <Bar dataKey="predicted" name="Прогноз" fill="#0ea5e9" radius={[6,6,0,0]}/>
        </BarChart>
      </ResponsiveContainer>
      <p className="text-[11px] text-slate-500 mt-2">Доля каждого класса среди всех объектов test. Видно, какие классы модель предсказывает чаще или реже, чем они встречаются.</p>
    </Card>
    <Card>
      <SectionTitle>Занижение / завышение класса</SectionTitle>
      <ResponsiveContainer width="100%" height={300}>
        <BarChart data={data.direction}>
          <XAxis dataKey="name" tick={{fontSize:12}}/><YAxis domain={[0,100]} unit="%" tick={{fontSize:11}} width={44}/>
          <Tooltip formatter={percent}/><Legend wrapperStyle={{fontSize:11}}/>
          <Bar dataKey="under" name="Занижение" fill="#f43f5e" radius={[6,6,0,0]}/>
          <Bar dataKey="over" name="Завышение" fill="#f59e0b" radius={[6,6,0,0]}/>
        </BarChart>
      </ResponsiveContainer>
      <p className="text-[11px] text-slate-500 mt-2">Доли ошибок внутри фактического класса: прогноз ниже или выше S1–S4. Если объектов класса нет, значение не определено.</p>
    </Card>
  </div>;
}
// The compact single-artifact export stores ROC points and threshold rates.
// Derive the missing chart series from those same test scores, without another fetch.
function cumulativeData(curve: Curve): Point[] {
  const prevalence=curve.prevalence;
  if(!finite(prevalence)||prevalence<=0||prevalence>=1)return [];
  return (curve.curves??[]).flatMap((r):Point[]=>{
    const tpr=r.tpr??r.recall, fpr=r.fpr;
    if(!finite(tpr)||!finite(fpr)||tpr<0||tpr>1||fpr<0||fpr>1)return [];
    const population=prevalence*tpr+(1-prevalence)*fpr;
    return [{population,gain:tpr,lift:population>0?tpr/population:null}];
  }).sort((a,b)=>(a.population??0)-(b.population??0));
}
function probabilityDistribution(curve: Curve): Point[] {
  const hist=curve.histogram??[];
  if(hist.length&&hist.every(r=>finite(r.score)&&finite(r.negative)&&finite(r.positive)&&r.negative>=0&&r.positive>=0)){
    const negative=hist.reduce((n,r)=>n+r.negative!,0), positive=hist.reduce((n,r)=>n+r.positive!,0);
    if(negative>0&&positive>0)return hist.map(r=>({score:r.score,negative:r.negative!/negative,positive:r.positive!/positive})).sort((a,b)=>(a.score??0)-(b.score??0));
  }
  // P(score >= t | actual class) is recall (positive) or FPR (negative).
  // Subtract successive tail probabilities to recover interval masses. The final
  // threshold at 1 includes scores exactly equal to 1; keep that mass separate.
  const rows=(curve.thresholds??[]).flatMap(r=>{
    const negative=r.fpr??(finite(r.specificity)?1-r.specificity:null), positive=r.recall;
    return finite(r.threshold)&&finite(negative)&&finite(positive)&&negative>=0&&negative<=1&&positive>=0&&positive<=1
      ?[{threshold:r.threshold,negative,positive}]:[];
  }).sort((a,b)=>a.threshold-b.threshold);
  if(rows.length<2||Math.abs(rows[0].threshold)>1e-8||Math.abs(rows[rows.length-1].threshold-1)>1e-8||Math.abs(rows[0].negative-1)>1e-8||Math.abs(rows[0].positive-1)>1e-8)return [];
  if(rows.some((r,i)=>i>0&&(r.threshold<=rows[i-1].threshold||r.negative>rows[i-1].negative+1e-8||r.positive>rows[i-1].positive+1e-8)))return [];
  // Aggregate to 20 readable bins if the saved thresholds contain the 0.05 grid.
  const grid=Array.from({length:21},(_,i)=>rows.find(r=>Math.abs(r.threshold-i/20)<1e-8));
  const edges=grid.every((r):r is typeof rows[number]=>r!==undefined)?grid:rows;
  return edges.map((r,i)=>{
    const next=edges[i+1];
    return {score:next?(r.threshold+next.threshold)/2:r.threshold,
      negative:Math.max(0,r.negative-(next?.negative??0)),positive:Math.max(0,r.positive-(next?.positive??0))};
  });
}
function ModelGraphs({ run, lab, classIndex, setClassIndex }: { run: Run; lab: Report; classIndex: number; setClassIndex: (i:number)=>void }) {
  const ev = run.lab?.test, curve = ev?.probability?.[classIndex];
  const thresholds = [...(curve?.thresholds??[])].sort((a,b)=>(a.threshold??0)-(b.threshold??0));
  const cls = run.classes[classIndex]??"";
  const cumulative=curve?cumulativeData(curve):[];
  const distribution=curve?probabilityDistribution(curve):[];
  const splitCounts=lab.split_counts??{};
  const splitRows=run.classes.map((name,i)=>({name,train:num(splitCounts.train?.[i]),validation:num(splitCounts.validation?.[i]),test:num(splitCounts.test?.[i])}));
  const hasClassMetrics=run.perClass.some(c=>finite(c.precision)||finite(c.recall)||finite(c.f1));
  const hasSplitCounts=splitRows.some(r=>finite(r.train)||finite(r.validation)||finite(r.test));
  const hasRecall = run.perClass.some(c=>finite(c.recall));
  const hasMatrix = run.matrix.length===run.classes.length && run.matrix.length>0 && run.matrix.every(row=>row.length===run.classes.length&&row.every(finite));
  return <section className="space-y-3">
    <h2 className="text-sm font-semibold">Графики выбранной модели</h2>
    {(hasRecall||hasMatrix)&&<div className={GRID}>
      {hasRecall&&<Card><SectionTitle>Распознано по классам · Recall</SectionTitle><ResponsiveContainer width="100%" height={300}><BarChart data={run.perClass.map(c=>({name:c.name,recall:c.recall==null?null:100*c.recall}))}><XAxis dataKey="name" tick={{fontSize:12}}/><YAxis domain={[0,100]} tick={{fontSize:11}} unit="%" width={42}/><Tooltip formatter={(v:number)=>finite(v)?`${v.toFixed(2)}%`:"—"}/><Bar dataKey="recall" radius={[6,6,0,0]}>{run.perClass.map(c=><Cell key={c.name} fill={colorOf(c.name)}/>)}</Bar></BarChart></ResponsiveContainer></Card>}
      {hasMatrix&&<ConfusionCard cm={run.matrix} classes={run.classes}/>}
    </div>}
    <SeverityCharts run={run}/>
    {(hasClassMetrics||hasSplitCounts)&&<div className={GRID}>
      {hasClassMetrics&&<Bars name="Precision / Recall / F1 по классам" data={run.perClass} keys={["precision","recall","f1"]}/>}
      {hasSplitCounts&&<Bars name="Распределение классов по выборкам" data={splitRows} keys={["train","validation","test"]}/>}
    </div>}
    {!!ev?.probability?.length&&<>
      <div className="flex flex-wrap items-center gap-3"><label htmlFor="accidents-ovr" className="text-xs font-medium">Класс для графиков OvR</label><select id="accidents-ovr" className={SELECT} value={classIndex} onChange={e=>setClassIndex(Number(e.target.value))}>{run.classes.map((c,i)=><option key={i} value={i} className="bg-bg text-slate-900 dark:text-slate-100">{c}</option>)}</select></div>
      {curve&&<div className={GRID}>
        {!!curve.curves?.length&&<Lines name={`ROC OvR · ${cls} · AUC ${fmt(curve.roc_auc)}`} data={curve.curves} x="fpr" keys={["tpr"]} diagonal unit/>}
        {!!curve.curves?.length&&<Lines name={`PR · ${cls} · AP ${fmt(curve.average_precision)}`} data={curve.curves} x="recall" keys={["precision"]} reference={curve.prevalence} unit/>}
        {!!distribution.length&&<Lines name="Probability distribution · actual positive / negative" data={distribution} x="score" keys={["negative","positive"]} intro={<p className="text-[11px] text-slate-500">Доли внутри фактических классов. {curve.histogram?.length?"Сохранённые интервалы вероятностей.":"Восстановлено по сохранённым порогам; точность соответствует этим интервалам."}</p>}/>}
        {!!thresholds.length&&<Lines name={`KS curve · ${cls} · ${fmt(curve.ks)}`} data={thresholds.map(r=>({threshold:r.threshold,tpr:r.recall??null,fpr:r.fpr??(r.specificity==null?null:1-r.specificity)}))} x="threshold" keys={["tpr","fpr"]}/>}
        {!!cumulative.length&&<Lines name="Cumulative gains" data={cumulative} x="population" keys={["gain"]} diagonal unit/>}
        {!!cumulative.length&&<Lines name="Cumulative lift" data={cumulative} x="population" keys={["lift"]} reference={1}/>}
        {!!thresholds.length&&<><Lines name="Метрики от порога · OvR" data={thresholds} x="threshold" keys={["precision","recall","f1"]}/><Lines name="MCC / G-Mean / Youden J · OvR" data={thresholds} x="threshold" keys={["mcc","g_mean","youden_j"]}/></>}
      </div>}
      <p className="text-[11px] text-slate-500">OvR: один класс против остальных. Кривые порога не изменяют сохранённое многоклассовое решение.</p>
    </>}
    {!hasRecall&&!hasMatrix&&!ev?.probability?.length&&<p className="text-xs text-slate-500">Для выбранного эксперимента нет сохранённых графиков.</p>}
  </section>;
}
function TrainingDiagnostics({ lab, run, runs }: { lab?: Report | null; run: Run; runs: Run[] }) {
  const cv=(lab?.models??[]).filter(m=>m.cv_scores?.length&&m.cv_scores.every(finite));
  const d=lab?.diagnostics, ev=run.lab?.test;
  const gap = runs.filter(r=>finite(r.values.f1_macro)&&finite(r.values.f1_weighted)).map(r=>({name:r.name, "Weighted F1 − Macro F1":r.values.f1_weighted!-r.values.f1_macro!}));
  const quality=runs.map(r=>({name:r.name,"Macro F1":num(r.values.f1_macro),"Weighted F1":num(r.values.f1_weighted),Accuracy:num(r.values.accuracy),"Balanced Accuracy":num(r.values.balanced_accuracy)})).filter(r=>Object.entries(r).some(([k,v])=>k!=="name"&&finite(v)));
  const selection=lab?.selection_metric??"f1_macro";
  const selectionRows=(lab?.models??[]).map(m=>({name:m.name,"Валидация":num(m.validation?.metrics?.[selection]),"Тест":num(m.test?.metrics?.[selection])})).filter(r=>finite(r["Валидация"])||finite(r["Тест"]));
  return <div className={GRID}>
    {!!gap.length&&<Bars name="Разрыв Weighted F1 и Macro F1 по моделям" data={gap} keys={["Weighted F1 − Macro F1"]}/>}
    {!!quality.length&&<Bars name="Как качество модели зависит от способа оценки" data={quality} keys={["Macro F1","Weighted F1","Accuracy","Balanced Accuracy"]}/>}
    {!!selectionRows.length&&<Bars name={`Валидация и тестовая выборка · ${selection==="f1_macro"?"Macro F1":selection}`} data={selectionRows} keys={["Валидация","Тест"]}/>}
    {!!cv.length&&<Bars name="CV train · min / mean / max · lab.json" data={cv.map(m=>({name:m.name,min:Math.min(...m.cv_scores!),mean:m.cv_scores!.reduce((a,b)=>a+b,0)/m.cv_scores!.length,max:Math.max(...m.cv_scores!)}))} keys={["min","mean","max"]}/>}
    {!!d?.learning_curve?.length&&<Lines name="Learning Curve · lab.json" data={d.learning_curve} x="x" keys={["train","validation"]}/>}
    {!!d?.validation_curve?.length&&<Lines name="Validation Curve · lab.json" data={d.validation_curve} x="x" keys={["train","validation"]}/>}
    {!!d?.optuna?.length&&<Lines name="Optuna · train CV score per trial" data={d.optuna} x="x" keys={["score"]}/>}
    {!!run.importance.length&&<Bars name="Важность признаков · метод зависит от модели" data={run.importance.slice(0,12)} keys={["value"]}/>}
    {!!ev?.calibration?.length&&<Lines name="Calibration / Reliability · top-label" data={ev.calibration} x="predicted" keys={["observed"]} diagonal unit/>}
  </div>;
}
export default function AccidentsPage() {
  const state = useScenarioLab();
  const lab = state?.report as AccidentLab | null | undefined;
  const report = accidentEnvelope(lab);
  const [selected, setSelected] = useState<string|null>(null);
  const [classIndex, setClassIndex] = useState(3);
  const runs=useMemo(()=>lab&&report?makeRuns(lab):[],[report,lab]);
  const newSplit = report?.meta.split_note?.includes("80/10/10") ?? false;
  const preferredBest = runs.find(r=>r.best);
  const current=runs.find(r=>r.id===selected)??preferredBest??runs.find(r=>r.best)??runs[0];
  const select=(r:Run)=>{setSelected(r.id);state?.choose(r.lab?.name??null);setClassIndex(Math.max(0,r.classes.indexOf("S4")));};
  if(state?.error)return <div className="space-y-4"><ReportError message={state.error}/><button type="button" className={SELECT} onClick={state.reload}>Повторить</button></div>;
  if(!lab)return <ReportSkeleton/>;
  if(!report)return <div className="space-y-4"><ReportError message="Требуется новый единый lab.json: выполните обновлённый ноутбук US Accidents (ячейка экспорта после обучения)."/><button type="button" className={SELECT} onClick={state?.reload}>Повторить</button></div>;
  const rare=report.meta.rare_classes??[], classes=report.meta.classes;
  const n=report.meta.narrative, nr=n as unknown as Record<string,string>;
  if(!current)return <ReportError message="Нет сохранённых моделей"/>;
  const idx=Math.min(classIndex,Math.max(0,current.classes.length-1));
  const metricCols=[...COLUMNS.filter(c=>c.key!=="train_seconds"),...rare.map(c=>({key:`recall:${c}`,label:`Recall ${c}`,pct:true}))].filter(c=>finite(current.values[c.key]));
  return <div className="space-y-6 min-w-0" data-export-model={current.name} data-export-lab-model={current.lab?.name} data-export-split="test" data-export-class={current.lab?idx:undefined}>
    <HeroCard kicker={report.meta.title} title={current.name} badges={[...(current.best?[{text:"best · val",tone:"success" as const}]:[]),...(current.baseline?[{text:"Baseline",tone:"danger" as const}]:[])]} value={fmt(current.values.f1_macro)} valueLabel="Macro F1" subtitle={report.meta.subtitle}/>
    <div className="flex flex-wrap gap-2">
      <Badge>{report.meta.dataset}</Badge><Badge>{fmtCompact(report.meta.n_samples)} аварий</Badge><Badge tone="danger">Дисбаланс {fmtInt(report.meta.target_stats.imbalance_ratio)} : 1</Badge><Badge tone="info">{report.meta.n_features} признаков</Badge><Badge tone="warning">Редкие классы: {rare.join(", ")||"—"}</Badge><Badge tone="info">{current.source} · test{newSplit ? " · 80/10/10" : ""}</Badge>
    </div>
    <DatasetSplit sizes={reportSplit(lab)} attribute="Признаков" value={report.meta.n_features} source="lab.json"/>
    <FamilyPicker runs={runs} current={current} onSelect={select}/>
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">{metricCols.map(c=><MetricTile key={c.key} label={c.label} value={display(c,current.values[c.key])} tone={c.key==="f1_macro"?"text-emerald-500":undefined}/>)}</div>
    <Comparison runs={runs} current={current} onSelect={select} rare={rare}/>
    <AccidentMap meta={report.map_data} />
    <ModelGraphs key={current.id} run={current} lab={lab} classIndex={idx} setClassIndex={setClassIndex}/>
    <section className="space-y-3">
      <h2 className="text-sm font-semibold">Диагностика обучения и данных</h2>
      <EdaBlock eda={report.eda} classes={classes}/>
      <TrainingDiagnostics lab={lab} run={current} runs={runs}/>
    </section>
    <SparkRunCard spark={report.meta.spark}/>
    <NarrativeCard items={[{title:"Данные",text:n.context},{title:"Метрика",text:n.why_hero},{title:"Почему не weighted и accuracy",text:nr.why_not_weighted},{title:"Поправка на prior",text:nr.prior_correction},{title:"Вывод исходного отчёта",text:n.main_conclusion},{title:"Разбиение исходного отчёта",text:report.meta.split_note}]} rules={n.rules}/>
    {lab&&<p className="text-[11px] text-slate-500">lab.json · {lab.split_note}</p>}
  </div>;
}
