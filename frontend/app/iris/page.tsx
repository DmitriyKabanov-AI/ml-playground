"use client";

import { useMemo, useState } from "react";
import { ScenarioShell } from "@/components/classification/ScenarioShell";
import { findLabModel, useScenarioLab } from "@/components/classification/ScenarioLabContext";
import type { Diagnostics, Model, Point } from "@/components/classification/labTypes";
import { Bars, Lines, DecisionBoundary } from "@/components/classification/charts/LabCharts";
import { HeroCard, MetricTile, ReportSkeleton } from "@/components/classification/original/reportUi";
import { Card, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { ConfusionMatrix } from "@/components/shared/ConfusionMatrix";
import { IrisLiveSimulator } from "@/components/iris/IrisLiveSimulator";
import { useAppStore } from "@/lib/store";
import { useJson } from "@/lib/data/loader";
import { metricsFromModel } from "@/lib/data/normalize";
import { useIrisData } from "@/lib/data/iris";

// Iris-only view. Shared lab components, report schemas and other tasks are unchanged.
const GRID = "grid grid-cols-1 lg:grid-cols-2 gap-5 [&>*]:min-w-0";
const SELECT = "rounded-lg border border-border bg-bg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 max-w-full";
const FAMILIES = ["Baseline", "Линейные", "Деревья", "Бустинг", "SVM", "KNN", "Bayes", "LDA / QDA", "Нейросети", "Другие"] as const;
type Family = typeof FAMILIES[number];
function family(name: string): Family {
  const n = name.toLowerCase();
  if (/baseline|dummy|prior|majority|constant|всегда|случайн/.test(n)) return "Baseline";
  if (/boost|xgb|lightgbm|catboost|\bgbt\b|\bhgb\b/.test(n)) return "Бустинг";
  if (/forest|tree|дерев|\brf\b|\bdt\b/.test(n)) return "Деревья";
  if (/logreg|logistic|elastic|ridge|perceptron|\bsgd\b|логист/.test(n)) return "Линейные";
  if (/svm|svc|support vector/.test(n)) return "SVM";
  if (/k[ -]*nn|neighbor|neighbour|сосед/.test(n)) return "KNN";
  if (/bayes|\bgnb\b|\bnb\b/.test(n)) return "Bayes";
  if (/discriminant|\blda\b|\bqda\b/.test(n)) return "LDA / QDA";
  if (/mlp|neural|нейро/.test(n)) return "Нейросети";
  return "Другие";
}
const COLUMNS = [
  { key: "f1_macro", label: "Macro F1", lower: false, pct: false },
  { key: "mcc", label: "MCC", lower: false, pct: false },
  { key: "accuracy", label: "Accuracy", lower: false, pct: true },
  { key: "precision_macro", label: "Precision macro", lower: false, pct: false },
  { key: "recall_macro", label: "Recall macro", lower: false, pct: false },
  { key: "roc_auc_ovr_macro", label: "ROC-AUC macro", lower: false, pct: false },
  { key: "average_precision_macro", label: "AP macro", lower: false, pct: false },
  { key: "log_loss", label: "Log Loss", lower: true, pct: false },
  { key: "train_seconds", label: "Обучение, с", lower: true, pct: false },
] as const;
type MetricKey = typeof COLUMNS[number]["key"];
type Run = {
  id: string; name: string; family: Family; source: "lab.json" | "report.json"; best: boolean;
  values: Partial<Record<MetricKey, number>>; classes: string[]; matrix: number[][];
  importance: { name: string; value: number }[]; lab?: Model;
};
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const fmt = (v: unknown, digits = 4) => finite(v) ? v.toFixed(digits) : "—";
function display(key: MetricKey, v: unknown) {
  if (!finite(v)) return "—";
  if (key === "accuracy") return `${(100 * v).toFixed(2)}%`;
  if (key === "train_seconds") return v.toFixed(3);
  return fmt(v);
}
function pick(raw: Record<string, unknown>, keys: string[]) {
  for (const k of keys) if (finite(raw[k])) return raw[k] as number;
  return undefined;
}
function values(raw: Record<string, unknown>, seconds?: unknown): Run["values"] {
  // No fallback from binary/weighted AUC to macro AUC: their meanings differ.
  return {
    f1_macro: pick(raw, ["f1_macro", "f1Macro"]), mcc: pick(raw, ["mcc"]),
    accuracy: pick(raw, ["accuracy"]), precision_macro: pick(raw, ["precision_macro", "precisionMacro"]),
    recall_macro: pick(raw, ["recall_macro", "recallMacro", "balanced_accuracy", "balancedAccuracy"]),
    roc_auc_ovr_macro: pick(raw, ["roc_auc_ovr_macro"]),
    average_precision_macro: pick(raw, ["average_precision_macro"]),
    log_loss: pick(raw, ["log_loss"]), train_seconds: finite(seconds) ? seconds : undefined,
  };
}
function MatrixOk(matrix: number[][], classes: string[]) {
  return classes.length > 0 && matrix.length === classes.length && matrix.every(r => Array.isArray(r) && r.length === classes.length && r.every(v => finite(v) && v >= 0));
}
function classRows(run: Run) {
  if (run.lab?.test.per_class?.length) return run.classes.map((name, i) => {
    const p = run.lab?.test.per_class[i];
    return { name, precision: p?.precision ?? null, recall: p?.recall ?? null, f1: p?.f1 ?? null };
  });
  if (!MatrixOk(run.matrix, run.classes)) return [];
  // Exact point metrics from the same original confusion matrix; no cross-report mixing.
  return run.classes.map((name, i) => {
    const tp = run.matrix[i][i], actual = run.matrix[i].reduce((a,b)=>a+b,0), predicted = run.matrix.reduce((a,r)=>a+r[i],0);
    return { name, precision: predicted ? tp / predicted : null, recall: actual ? tp / actual : null, f1: actual + predicted ? 2 * tp / (actual + predicted) : null };
  });
}
function FamilyPicker({ runs, current, onSelect }: { runs: Run[]; current: Run; onSelect: (r: Run) => void }) {
  const available = FAMILIES.filter(f => runs.some(r=>r.family===f));
  const best = runs.find(r=>r.best);
  return <div className="space-y-3">
    <div className="flex flex-wrap gap-3 items-center">
      <div role="group" aria-label="Семейство моделей Iris" className="flex flex-wrap flex-1 gap-1 rounded-xl border border-border p-1 min-w-0">
        {available.map(f=><button key={f} type="button" aria-pressed={current.family===f} onClick={()=>{if(current.family!==f){const next=best?.family===f?best:runs.find(r=>r.family===f);if(next)onSelect(next);}}} className={`min-w-[5rem] flex-1 rounded-lg px-3 py-2 text-xs font-semibold transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400 ${current.family===f?"bg-gradient-to-b from-indigo-400 to-indigo-600 text-white shadow-lg shadow-indigo-500/30":"hover:bg-slate-500/10"}`}>{f}{best?.family===f?" ★":""}</button>)}
      </div>
      <a href="#iris-comparison" className="rounded-xl border border-border px-4 py-2 text-sm font-medium hover:border-primary-500/50">Сравнить</a>
    </div>
    <div role="group" aria-label="Выбор модели Iris" className="flex flex-wrap gap-2">
      {runs.filter(r=>r.family===current.family).map(r=><button key={r.id} type="button" aria-pressed={r.id===current.id} onClick={()=>onSelect(r)} className={`rounded-full border px-5 py-2 text-sm font-medium transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400 ${r.id===current.id?"border-indigo-500 bg-gradient-to-b from-indigo-400 to-indigo-600 text-white shadow-lg shadow-indigo-500/30":"border-border hover:border-indigo-500/50"}`}>{r.name}{r.best?" ★":""}</button>)}
    </div>
  </div>;
}
function Comparison({ runs, current, onSelect }: { runs: Run[]; current: Run; onSelect: (r: Run) => void }) {
  const [sort,setSort]=useState<MetricKey>("mcc");
  const columns=COLUMNS.filter(c=>runs.some(r=>finite(r.values[c.key])));
  const column=columns.find(c=>c.key===sort)??columns[0];
  const sorted=[...runs].sort((a,b)=>{
    if(!column)return a.name.localeCompare(b.name);
    const x=a.values[column.key], y=b.values[column.key];
    if(!finite(x))return finite(y)?1:0;
    if(!finite(y))return -1;
    return column.lower?x-y:y-x;
  });
  return <Card id="iris-comparison" className="!p-4 space-y-3 scroll-mt-5">
    <CardTitle>Сравнение всех моделей</CardTitle>
    {runs.some(r=>r.source==="report.json")&&runs.some(r=>r.source==="lab.json")&&<p className="text-[11px] text-slate-500">Источники указаны у моделей: результаты отдельных экспериментов могут различаться по выборкам.</p>}
    {column&&<select aria-label="Сортировка моделей" value={column.key} onChange={e=>setSort(e.target.value as MetricKey)} className={SELECT}>{columns.map(c=><option className="bg-bg text-slate-900 dark:text-slate-100" key={c.key} value={c.key}>{c.label}</option>)}</select>}
    <div className="overflow-x-auto scrollbar-thin"><table className="w-full text-xs table-fixed min-w-[560px]">
      <thead><tr><th scope="col" className="text-left p-2 w-[23%]">Модель</th>{columns.map(c=><th scope="col" key={c.key} aria-sort={column?.key===c.key?(c.lower?"ascending":"descending"):"none"} className="p-1.5 text-right break-words leading-tight">{c.label}{column?.key===c.key?(c.lower?" ↑":" ↓"):""}</th>)}</tr></thead>
      <tbody>{sorted.map(r=><tr key={r.id} className={`border-t border-border ${r.id===current.id?"bg-indigo-500/5":""}`}><td className="p-1.5"><button type="button" aria-pressed={r.id===current.id} onClick={()=>onSelect(r)} className={`w-full rounded-xl border px-2 py-2 text-left font-semibold break-words transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400 ${r.id===current.id?"border-indigo-500/70 bg-indigo-500/10 shadow-[0_0_10px_rgba(99,102,241,0.18)]":"border-border hover:border-indigo-500/50"}`}>{r.name}{r.best?" ★":""}<span className="block text-[10px] font-normal text-slate-500 dark:text-slate-400 mt-0.5">{r.source}</span></button></td>{columns.map(c=><td key={c.key} className="p-1.5 font-mono text-right tabular-nums" title={display(c.key,r.values[c.key])}>{display(c.key,r.values[c.key])}</td>)}</tr>)}</tbody>
    </table></div>
  </Card>;
}
function normalizedHistogram(rows: Point[]): Point[] {
  const neg=rows.reduce((s,r)=>s+(r.negative??0),0),pos=rows.reduce((s,r)=>s+(r.positive??0),0);
  return rows.map(r=>({...r,negative:(r.negative??0)/Math.max(1,neg),positive:(r.positive??0)/Math.max(1,pos)}));
}
function ModelGraphs({ run, classIdx, onClass }: { run: Run; classIdx: number; onClass:(i:number)=>void }) {
  const ev=run.lab?.test, curve=ev?.probability?.[classIdx];
  const rows=classRows(run);
  const thresholds=[...(curve?.thresholds??[])].sort((a,b)=>(a.threshold??0)-(b.threshold??0));
  const cls=run.classes[classIdx]??"";
  return <>
    <div className={GRID}>
      {MatrixOk(run.matrix,run.classes)&&<ConfusionMatrix labels={run.classes} matrix={run.matrix}/>}
      {rows.some(r=>finite(r.precision)||finite(r.recall)||finite(r.f1))&&<Bars name="Precision / Recall / F1 по классам" data={rows} keys={["precision","recall","f1"]}/>}
      {!!run.importance.length&&<Bars name="Важность признаков · метод зависит от модели" data={run.importance.slice(0,12)} keys={["value"]}/>}
      {!!ev?.calibration?.length&&<Lines name="Calibration / Reliability · top-label" data={ev.calibration} x="predicted" keys={["observed"]} diagonal unit/>}
    </div>
    {!!ev?.probability?.length&&<>
      <div className="flex flex-wrap items-center gap-3"><label htmlFor="iris-ovr" className="text-xs font-medium">Класс для графиков OvR</label><select id="iris-ovr" aria-label="Класс для графиков OvR" className={SELECT} value={classIdx} onChange={e=>onClass(Number(e.target.value))}>{run.classes.map((c,i)=><option key={i} value={i}>{c}</option>)}</select></div>
      {curve&&<div className={GRID}>
        {!!curve.curves?.length&&<><Lines name={`ROC OvR · ${cls} · AUC ${fmt(curve.roc_auc)}`} data={curve.curves} x="fpr" keys={["tpr"]} diagonal unit/><Lines name={`PR · ${cls} · AP ${fmt(curve.average_precision)}`} data={curve.curves} x="recall" keys={["precision"]} reference={curve.prevalence} unit/></>}
        {!!curve.histogram?.length&&<Lines name={`Probability distribution · ${cls} / остальные`} data={normalizedHistogram(curve.histogram)} x="score" keys={["negative","positive"]}/>}
        {!!thresholds.length&&<Lines name={`KS curve · ${cls} · ${fmt(curve.ks)}`} data={thresholds.map(r=>({threshold:r.threshold,tpr:r.recall??null,fpr:r.fpr??(r.specificity==null?null:1-r.specificity)}))} x="threshold" keys={["tpr","fpr"]}/>}
        {!!curve.curves?.length&&<><Lines name="Cumulative gains" data={curve.curves} x="population" keys={["gain"]} diagonal unit/><Lines name="Cumulative lift" data={curve.curves} x="population" keys={["lift"]} reference={1}/></>}
        {!!thresholds.length&&<><Lines name="Метрики от порога · OvR" data={thresholds} x="threshold" keys={["precision","recall","f1"]}/><Lines name="MCC / G-Mean / Youden J · OvR" data={thresholds} x="threshold" keys={["mcc","g_mean","youden_j"]}/></>}
      </div>}
      <p className="text-[11px] text-slate-500">OvR: один класс против остальных. Кривые порога не изменяют сохранённое многоклассовое решение.</p>
    </>}
    {run.source==="report.json"&&<p className="text-xs text-slate-500">Для этой модели показаны только результаты исходного отчёта. Графики другого эксперимента не подставляются.</p>}
  </>;
}
function IrisDiagnostics({ d, classes, best, models }: { d?: Diagnostics; classes: string[]; best: string|null; models: Model[] }) {
  const shap=d?.shap;
  const cv=models.filter(m=>m.cv_scores?.length&&m.cv_scores.every(finite));
  if(!d&&!cv.length)return null;
  return <section className="space-y-3">
    <h2 className="text-sm font-semibold">Диагностика обучения и данных</h2>
    <p className="text-xs text-slate-500">Отдельные сохранённые эксперименты. Не переключаются вместе с основной моделью. Лучшая модель lab.json: {best??"—"}.</p>
    <div className={GRID}>
      {!!d?.learning_curve?.length&&<Lines name="Learning Curve · Logistic Regression" data={d.learning_curve} x="x" keys={["train","validation"]}/>}
      {!!d?.validation_curve?.length&&<Lines name="Validation Curve · Logistic Regression / C" data={d.validation_curve} x="x" keys={["train","validation"]}/>}
      {!!d?.decision_boundary&&<DecisionBoundary data={d.decision_boundary} classes={classes}/>}
      {!!d?.pdp_ice?.rows.length&&<Lines name={`PDP / ICE · ${d.pdp_ice.feature} → ${d.pdp_ice.target}`} data={d.pdp_ice.rows} x="x" keys={["mean",...Object.keys(d.pdp_ice.rows[0]??{}).filter(k=>k.startsWith("ice"))]}/>}
      {!!shap?.values.length&&<Bars name={`SHAP · mean |value| · ${shap.target}`} data={shap.features.map((name,i)=>({name,impact:shap.values.reduce((s,r)=>s+Math.abs(r[i]),0)/shap.values.length}))} keys={["impact"]}/>}
      {!!shap?.values[0]?.length&&<Bars name={`SHAP · первый объект validation · ${shap.target}`} data={shap.features.map((name,i)=>({name,impact:shap.values[0][i]}))} keys={["impact"]}/>}
      {!!d?.optuna?.length&&<Lines name="Optuna · train CV score per trial" data={d.optuna} x="x" keys={["score"]}/>}
      {!!cv.length&&<Bars name="CV train · min / mean / max" data={cv.map(m=>({name:m.name,min:Math.min(...m.cv_scores!),mean:m.cv_scores!.reduce((a,b)=>a+b,0)/m.cv_scores!.length,max:Math.max(...m.cv_scores!)}))} keys={["min","mean","max"]}/>}
      {!!d?.correlation&&<Card><CardTitle>Корреляции признаков · train</CardTitle><div className="overflow-x-auto mt-3"><table className="w-full text-[11px] text-center"><thead><tr><th/>{d.correlation.features.map(f=><th key={f} className="p-1 break-words">{f}</th>)}</tr></thead><tbody>{d.correlation.matrix.map((r,i)=><tr key={i}><th className="p-1 break-words">{d.correlation!.features[i]}</th>{r.map((v,j)=><td key={j} className="p-2 rounded font-mono" style={{background:`rgba(${v>=0?"99,102,241":"244,63,94"},${Math.abs(v)*.45})`}}>{fmt(v,2)}</td>)}</tr>)}</tbody></table></div></Card>}
      {d?.bootstrap&&<Card><CardTitle>Bootstrap · fixed model / test</CardTitle><p className="font-mono text-xl mt-3">95% CI: {fmt(d.bootstrap.lo)} — {fmt(d.bootstrap.hi)}</p><p className="text-xs text-slate-500 mt-1">{d.bootstrap.metric} · {d.bootstrap.replicates} реплик · IID-допущение, без учёта подбора модели.</p></Card>}
      {d?.errors&&<Card><CardTitle>Ошибки лучшей модели · test</CardTitle>{d.errors.length?d.errors.map((e,i)=><div key={i} className="border-b border-border py-2 text-xs"><b>{e.actual} → {e.predicted}</b> · confidence {fmt(e.confidence)}<div className="text-slate-500 mt-1">{Object.entries(e.features).map(([k,v])=>`${k}: ${v}`).join(" · ")}</div></div>):<p className="text-sm mt-3">Ошибок на данном holdout нет.</p>}</Card>}
    </div>
  </section>;
}
export default function IrisPage(){return <ScenarioShell task="iris" heading="Iris"><IrisContent/></ScenarioShell>;}
function IrisContent(){
  const state=useScenarioLab(), lab=state?.report;
  const {selectedModel,setSelectedModel}=useAppStore();
  const {data:original,loading:originalLoading,error:originalError}=useJson<any>("classification/iris/report.json");
  const {iris,loading:irisLoading,error:irisError}=useIrisData();
  const [classIndex,setClassIndex]=useState(0);
  const runs=useMemo<Run[]>(()=>{
    const list:Run[]=(lab?.models??[]).map(m=>({id:`lab:${m.name}`,name:m.name,family:family(m.name),source:"lab.json",best:m.name===lab?.best_model,values:values(m.test.metrics,m.train_seconds),classes:lab!.classes,matrix:m.test.confusion_matrix??[],importance:m.feature_importance??[],lab:m}));
    // Exact aliases only; keep original-only models instead of losing them.
    for(const m of original?.models??[]){
      if(typeof m?.name!=="string"||findLabModel(lab,m.name))continue;
      if(list.some(r=>r.id===`original:${m.name}`))continue;
      list.push({id:`original:${m.name}`,name:m.name,family:family(m.name),source:"report.json",best:!lab&&m.name===original?.headline?.best_model,values:values({...m.metrics,...metricsFromModel(m)},m.train_seconds??m.metrics?.train_seconds),classes:original?.meta?.classes??[],matrix:m.confusion_matrix??[],importance:m.feature_importance??[]});
    }
    return list;
  },[lab,original]);
  const remembered=selectedModel["iris"];
  const alias=remembered?findLabModel(lab,remembered):undefined;
  const current=runs.find(r=>r.id===remembered)??runs.find(r=>r.name===state?.chosen)??runs.find(r=>r.name===alias?.name)??runs.find(r=>r.name===remembered)??runs.find(r=>r.best)??runs[0];
  const select=(r:Run)=>{setSelectedModel("iris",r.name);state?.choose(r.lab?.name??null);setClassIndex(0);};
  if(!current){
    if((!state?.error&&!lab)||originalLoading)return <ReportSkeleton/>;
    return <Card><p className="text-rose-500 text-sm">Данные Iris недоступны: {state?.error??originalError??"нет моделей"}</p><button type="button" className="mt-3 text-primary-500 text-xs underline" onClick={()=>state?.reload()}>Повторить загрузку lab.json</button></Card>;
  }
  const idx=Math.min(classIndex,Math.max(0,current.classes.length-1));
  const sampleCount=current.matrix.flat().reduce((s,v)=>s+(finite(v)?v:0),0);
  const mainMetric=finite(current.values.mcc)?"mcc":"f1_macro";
  return <div className="space-y-6 min-w-0" data-export-model={current.name} data-export-lab-model={current.lab?.name} data-export-split={current.lab?"test":undefined} data-export-class={current.lab?idx:undefined}>
    <HeroCard kicker="Iris · Многоклассовая классификация" title={current.name} badges={current.best?[{text:current.lab?"best · val":"best · report",tone:"success"}]:[]} value={display(mainMetric,current.values[mainMetric])} valueLabel={mainMetric==="mcc"?"MCC":"Macro F1"} subtitle="Сбалансированный датасет: три вида ирисов, четыре признака."/>
    <div className="flex flex-wrap gap-2"><Badge>150 образцов</Badge><Badge>3 класса</Badge><Badge>4 признака</Badge><Badge tone="info">{current.source} · test</Badge>{sampleCount>0&&<Badge>Test · {sampleCount} объектов</Badge>}</div>
    {state?.error&&<p className="text-xs text-slate-500">lab.json недоступен ({state.error}); показан исходный отчёт. <button className="text-primary-500 underline" onClick={()=>state.reload()}>Повторить</button></p>}
    {!originalLoading&&originalError&&lab&&<p className="text-xs text-slate-500">Исходный report.json недоступен; доступны модели из lab.json.</p>}
    <FamilyPicker runs={runs} current={current} onSelect={select}/>
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">{COLUMNS.filter(c=>c.key!=="train_seconds"&&finite(current.values[c.key])).map(c=><MetricTile key={c.key} label={c.label} value={display(c.key,current.values[c.key])}/>)}</div>
    <Comparison runs={runs} current={current} onSelect={select}/>
    <ModelGraphs key={current.id} run={current} classIdx={idx} onClass={setClassIndex}/>
    <IrisDiagnostics d={lab?.diagnostics} classes={lab?.classes??current.classes} best={lab?.best_model??null} models={lab?.models??[]}/>
    <section className="space-y-3"><h2 className="text-sm font-semibold">Демонстрационный симулятор Iris</h2><p className="text-xs text-slate-500">Симулятор использует исходные точки Iris; не является инференсом выбранной модели.</p>{iris?.points?.length?<IrisLiveSimulator data={iris.points}/>:<Card><p className="text-xs text-slate-500">{irisLoading?"Загрузка точек Iris…":`Точки недоступны${irisError?`: ${irisError}`:""}.`}</p></Card>}</section>
    {lab&&<p className="text-[11px] text-slate-500">★ — выбор модели по сохранённой validation. Метрики и графики выбранной модели — test. {lab.split_note}</p>}
  </div>;
}
