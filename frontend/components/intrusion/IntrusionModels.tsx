"use client";
import { useId, useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import { Card, CardTitle } from "@/components/ui/Card";
import type { BinaryModel } from "@/lib/data/reports";
import type { Model as LabModel, Report as LabReport } from "@/components/classification/labTypes";

export type Source = "report" | "lab";
export type IntrusionChoice = { name: string; original?: BinaryModel; lab?: LabModel; labBest: boolean };
export type IntrusionRun = { choice: IntrusionChoice; source: Source; best: boolean; baseline: boolean; values: Values };

const families = ["Baseline", "Линейные", "Деревья", "Бустинг", "Bayes", "SVM", "Ближайшие соседи", "Нейросети", "Ансамбли", "Аномалии", "Другие"] as const;
export function intrusionFamily(choice: IntrusionChoice): typeof families[number] {
  const n = choice.name.toLowerCase();
  const compact = n.replace(/[^a-zа-яё0-9]/g, "");
  if (choice.original?.is_baseline || /baseline|dummy|trainprior|всегда|majority|constant/.test(compact)) return "Baseline";
  if (/isolationforest|localoutlier|lof|anomalydetect/.test(compact)) return "Аномалии";
  if (/gbt|gradboost|gradientboost|xgboost|lightgbm|catboost|adaboost|histgradientboost|boosting/.test(compact)) return "Бустинг";
  if (/randomforest|decisiontree|extratrees|^rf|^dt|^cart|дерев/.test(compact)) return "Деревья";
  if (/naivebayes|bayes|^gnb|^mnb|^bnb/.test(compact)) return "Bayes";
  if (/svm|svc|linearsvc|supportvector/.test(compact)) return "SVM";
  if (/logreg|logistic|elasticnet|linear|sgd|perceptron|^lr$/.test(compact)) return "Линейные";
  if (/knn|nearestneighbor/.test(compact)) return "Ближайшие соседи";
  if (/mlp|neural|нейро|deep/.test(compact)) return "Нейросети";
  if (/ensemble|stacking|voting|bagging/.test(compact)) return "Ансамбли";
  return "Другие";
}

// Hide only the train-prior baseline; keep its saved artifacts intact.
export function isTrainPrior(name: string): boolean {
  return /trainprior/.test(name.toLowerCase().replace(/[^a-z0-9]/g, ""));
}

// Match exact names only. A similarly named balanced or weighted model is a separate candidate.
export function intrusionChoices(originals: BinaryModel[], lab: LabReport | null): IntrusionChoice[] {
  const choices = new Map<string, IntrusionChoice>();
  originals.forEach(model => choices.set(model.name, { name: model.name, original: model, labBest: false }));
  lab?.models.forEach(model => choices.set(model.name, { ...choices.get(model.name), name: model.name, lab: model, labBest: model.name === lab.best_model }));
  return Array.from(choices.values()).filter(choice => !isTrainPrior(choice.name));
}
export function sourceFor(choice: IntrusionChoice, preferred: Source): Source {
  return choice[preferred === "report" ? "original" : "lab"] ? preferred : preferred === "report" ? "lab" : "report";
}
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const first = (...values: unknown[]): number | null => values.find(finite) ?? null;
const ratio = (a: number, b: number) => b > 0 ? a / b : null;
export function matrixMetrics(matrix: unknown): Values {
  if (!Array.isArray(matrix) || matrix.length !== 2 || !matrix.every(row => Array.isArray(row) && row.length === 2 && row.every(v => finite(v) && v >= 0))) return {};
  const [[tn, fp], [fn, tp]] = matrix as number[][];
  const recall = ratio(tp, tp + fn), specificity = ratio(tn, tn + fp);
  return { tp, fp, fn, tn, recall, precision: ratio(tp, tp + fp), f1: ratio(2 * tp, 2 * tp + fp + fn),
    fpr: ratio(fp, fp + tn), accuracy: ratio(tp + tn, tp + tn + fp + fn),
    balanced_accuracy: recall !== null && specificity !== null ? (recall + specificity) / 2 : null,
    mcc: ratio(tp * tn - fp * fn, Math.sqrt((tp + fp) * (tp + fn) * (tn + fp) * (tn + fn))) };
}

export const intrusionColumns = [
  ["mcc", "MCC", false], ["pr_auc", "PR-AUC", false], ["ap", "Average Precision", false],
  ["roc_auc", "ROC-AUC", false], ["recall", "Recall · атаки", false], ["precision", "Precision", false],
  ["f1", "F1", false], ["fpr", "FPR", true], ["fp", "FP", true], ["fn", "FN", true],
  ["balanced_accuracy", "Balanced acc.", false], ["accuracy", "Accuracy", false],
  ["threshold", "Порог", null], ["train_sec", "Время обучения", true],
] as const;
type Key = typeof intrusionColumns[number][0];
type Values = Record<string, number | null | undefined>;

// Saved metrics and probabilities stay tied to a single experiment. AP is not PR-AUC.
export function intrusionRun(choice: IntrusionChoice, preferred: Source, timings?: Record<string, number>): IntrusionRun {
  const source = sourceFor(choice, preferred);
  const baseline = intrusionFamily(choice) === "Baseline";
  if (source === "lab" && choice.lab) {
    const model = choice.lab, ev = model.test, m = ev.metrics, p = ev.per_class?.[1] ?? {}, curve = ev.probability?.[1];
    const d = matrixMetrics(ev.confusion_matrix);
    return { choice, source, best: choice.labBest, baseline, values: {
      ...d, mcc: first(m.mcc, d.mcc), pr_auc: first(m.pr_auc_trapezoid, curve?.pr_auc_trapezoid, m.pr_auc),
      ap: first(m.average_precision, curve?.average_precision), roc_auc: first(m.roc_auc, curve?.roc_auc),
      recall: first(m.sensitivity, m.recall, m.recall_pos, p.recall, d.recall),
      precision: first(m.precision, m.precision_pos, p.precision, d.precision),
      f1: first(m.f1, m.f1_pos, p.f1, d.f1), fpr: first(m.fpr, p.fpr, d.fpr),
      fp: first(d.fp, p.fp, m.fp), fn: first(d.fn, p.fn, m.fn),
      accuracy: first(m.accuracy, d.accuracy), balanced_accuracy: first(m.balanced_accuracy, d.balanced_accuracy),
      threshold: first(ev.threshold, ev.thresholds?.[1]), train_sec: baseline ? null : first(model.train_seconds),
      brier_score: first(m.brier_score), brier_skill_score: first(m.brier_skill_score),
    } };
  }
  const model = choice.original!;
  const m = model.metrics as unknown as Values;
  const c = model.confusion_counts;
  const d = matrixMetrics([[c.tn, c.fp], [c.fn, c.tp]]);
  const extra = model as unknown as Values;
  const sparkTime = Object.entries(timings ?? {}).find(([name]) => name.trim().toLowerCase() === `обучение · ${choice.name}`.toLowerCase())?.[1];
  return { choice, source, best: !!model.is_best, baseline, values: {
    ...d, mcc: first(m.mcc, d.mcc), pr_auc: first(model.pr_auc), ap: first(m.average_precision, m.ap, extra.ap), roc_auc: first(model.roc_auc),
    recall: first(m.recall_pos, d.recall), precision: first(m.precision_pos, d.precision), f1: first(m.f1_pos, d.f1),
    fpr: first(m.fpr, d.fpr), accuracy: first(m.accuracy, d.accuracy), balanced_accuracy: first(m.balanced_accuracy, d.balanced_accuracy),
    threshold: first(model.threshold), train_sec: baseline ? null : first(extra.train_seconds, sparkTime),
    brier_score: first(m.brier_score, m.brier, extra.brier), brier_skill_score: first(m.brier_skill_score, m.brier_skill),
  } };
}
export function intrusionFormat(key: string, value: unknown): string {
  if (!finite(value)) return "—";
  if (["fp", "fn", "tp", "tn"].includes(key)) return value.toLocaleString("ru-RU");
  if (key === "train_sec") {
    if (value >= 60) { const s = Math.round(value); return `${Math.floor(s / 60)} мин ${s % 60} с`; }
    return `${Number(value.toFixed(2))} с`;
  }
  if (["recall", "precision", "accuracy", "balanced_accuracy", "fpr"].includes(key)) return `${(value * 100).toFixed(key === "fpr" ? 4 : key === "accuracy" ? 3 : 2)}%`;
  return value.toFixed(key === "threshold" ? 3 : 4);
}

export function IntrusionModelSelector({ runs, selected, onSelect }: { runs: IntrusionRun[]; selected: IntrusionRun; onSelect: (name: string) => void }) {
  const groups = families.map(family => ({ family, items: runs.filter(r => intrusionFamily(r.choice) === family) })).filter(g => g.items.length);
  const activeFamily = intrusionFamily(selected.choice);
  const activeItems = groups.find(g => g.family === activeFamily)?.items ?? [];
  return <div className="space-y-4" aria-label="Выбор модели Network Intrusion">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div role="group" aria-label="Семейство моделей" className="flex min-w-0 flex-1 flex-wrap items-stretch gap-1 rounded-xl border border-border p-1">
        {groups.map(({ family, items }) => <button key={family} type="button" aria-pressed={family === activeFamily}
          onClick={() => { if (family !== activeFamily) onSelect((items.find(r => r.best) ?? items[0]).choice.name); }}
          className={`min-w-[5rem] flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400 ${family === activeFamily ? "bg-gradient-to-b from-indigo-400 to-indigo-600 text-white shadow-lg shadow-indigo-500/30" : "text-slate-600 dark:text-slate-300 hover:bg-slate-500/10"}`}>
          {family}{items.some(r => r.best) && <span className="ml-1">★</span>}
        </button>)}
      </div>
      <a href="#intrusion-model-comparison" className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-border px-4 py-3 text-sm font-semibold text-slate-600 transition-all hover:border-indigo-500/50 hover:text-indigo-500 dark:text-slate-300"><ArrowLeftRight size={18} aria-hidden="true" /> Сравнить</a>
    </div>
    <div role="group" aria-label={`Модели: ${activeFamily}`} className="flex flex-wrap gap-2">
      {activeItems.map(r => <button type="button" key={r.choice.name} aria-pressed={r.choice.name === selected.choice.name} onClick={() => onSelect(r.choice.name)} className={`rounded-full border px-5 py-2 text-sm font-medium transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400 ${r.choice.name === selected.choice.name ? "border-indigo-500 bg-gradient-to-b from-indigo-400 to-indigo-600 text-white shadow-lg shadow-indigo-500/30" : "border-border text-slate-600 hover:border-indigo-500/50 dark:text-slate-400"}`}>
        {r.baseline ? r.choice.name.replace(/^Baseline\s*[·:–—-]\s*/i, "") : r.choice.name}{r.best && <span className="ml-1">★</span>}
      </button>)}
    </div>
  </div>;
}

export function IntrusionComparisonTable({ runs, selected, onSelect }: { runs: IntrusionRun[]; selected: string; onSelect: (name: string) => void }) {
  const [sortKey, setSortKey] = useState<Key>("mcc");
  const filterId = `intrusion-mc-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  // Threshold is a setting, not a quality ranking. Sort it ascending, never highlight it as best.
  const lower = intrusionColumns.find(c => c[0] === sortKey)?.[2] !== false;
  const compare = (a: IntrusionRun, b: IntrusionRun) => {
    const x = a.values[sortKey], y = b.values[sortKey];
    if (!finite(x)) return finite(y) ? 1 : 0;
    if (!finite(y)) return -1;
    return lower ? x - y : y - x;
  };
  const trained = runs.filter(r => !r.baseline).sort(compare), baselines = runs.filter(r => r.baseline).sort(compare);
  const best: Values = {};
  intrusionColumns.forEach(([key, , direction]) => {
    const values = trained.map(r => r.values[key]).filter(finite);
    // Do not rank metrics across mixed experiments: sample sizes and PR-AUC methods can differ.
    if (values.length && direction !== null && new Set(trained.map(r => r.source)).size <= 1) best[key] = direction ? Math.min(...values) : Math.max(...values);
  });
  return <div id="intrusion-model-comparison" className="scroll-mt-24 min-w-0">
    <Card className="mc-comparison !p-4 space-y-3">
      <svg aria-hidden="true" style={{ position: "absolute", width: 0, height: 0 }}>
        <filter id={`${filterId}-1`} x="-100%" y="-100%" width="300%" height="300%"><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 9 0" /></filter>
        <filter id={`${filterId}-2`} x="-100%" y="-100%" width="300%" height="300%"><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 3 0" /></filter>
        <filter id={`${filterId}-3`} x="-100%" y="-100%" width="300%" height="300%"><feColorMatrix values="1 0 0 0.2 0  0 1 0 0.2 0  0 0 1 0.2 0  0 0 0 2 0" /></filter>
      </svg>
      <CardTitle>Сравнение всех моделей</CardTitle>
      <p className="text-[11px] text-slate-500">Сохранённые результаты test при исходных порогах. ★ — выбор в соответствующем отчёте. PR-AUC и AP не взаимозаменяемы; разные отчёты могут использовать разные выборки и способы оценки. «—» — нет данных.</p>
      <select aria-label="Сортировка моделей" className="mc-sort rounded-lg border border-border px-3 py-2 text-xs max-w-full" value={sortKey} onChange={e => setSortKey(e.target.value as Key)}>
        {intrusionColumns.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <div className="mc-table-wrap">
        <table className="mc-table w-full" role="table" aria-label="Сравнение всех моделей Network Intrusion">
          <colgroup><col className="mc-col-model" />{intrusionColumns.map(([key]) => <col key={key} className={key === "train_sec" ? "mc-col-time" : undefined} />)}</colgroup>
          <thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader" className="mc-model-cell text-left">Модель</th>{intrusionColumns.map(([key, label]) => <th key={key} scope="col" role="columnheader" aria-sort={key === sortKey ? (lower ? "ascending" : "descending") : "none"} className="text-right">{label}{key === sortKey && <span aria-hidden="true">{lower ? " ↑" : " ↓"}</span>}</th>)}</tr></thead>
          <tbody role="rowgroup">{[...trained, ...baselines].map((r, i) => <tr key={r.choice.name} role="row" className={`border-t border-border ${i === trained.length && trained.length ? "border-t-2" : ""}`}>
            <td role="cell" className="mc-model-cell font-semibold"><button type="button" aria-pressed={r.choice.name === selected} className="mc-btn" onClick={() => onSelect(r.choice.name)}>
              <span aria-hidden="true" className="mc-spin mc-spin-blur" style={{ filter: `blur(2em) url(#${filterId}-1)` }} />
              <span aria-hidden="true" className="mc-spin mc-spin-intense" style={{ filter: `blur(.25em) url(#${filterId}-2)` }} />
              <span className="mc-border"><span aria-hidden="true" className="mc-spin mc-spin-inside" style={{ filter: `blur(2px) url(#${filterId}-3)` }} /><span className="mc-face"><b>{r.choice.name}{r.best ? " ★" : ""}</b><small>{r.source}.json</small></span></span>
            </button></td>
            {intrusionColumns.map(([key, label]) => <td role="cell" key={key} data-label={label} className={`font-mono text-right ${!r.baseline && finite(r.values[key]) && best[key] === r.values[key] ? "font-semibold" : ""}`}><span className="mc-value">{intrusionFormat(key, r.values[key])}</span></td>)}
          </tr>)}</tbody>
        </table>
      </div>
    </Card>
  </div>;
}
