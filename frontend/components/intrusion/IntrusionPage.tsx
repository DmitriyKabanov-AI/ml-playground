"use client";
import { DatasetSplit, reportSplit, modelSplit } from "@/components/classification/DatasetSplit";
import { useScenarioLab } from "@/components/classification/ScenarioLabContext";
import { LabDashboard } from "@/components/classification/LabDashboard";
import { IntrusionModelSelector, IntrusionComparisonTable, intrusionChoices, intrusionRun, intrusionFormat, type IntrusionLabModel } from "./IntrusionModels";
import { useState } from "react";
import dynamic from "next/dynamic";
const CyberThreatObservatory = dynamic(() => import("./CyberThreatObservatory"), {ssr:false});
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell,
} from "@/components/classification/charts/ScenarioCharts";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import {
  HeroCard, MetricTile, NarrativeCard, SparkRunCard, BinaryConfusion, SectionTitle, ReportError, ReportSkeleton,
} from "@/components/classification/original/reportUi";
import {
  IntrusionThresholdPanel, IntrusionAlertCard, IntrusionModelComparison,
} from "@/components/intrusion/IntrusionInsights";
import {
  IntrusionReport, BinaryModel, countsAt, derive,
  fmtPct, fmtNum, fmtInt, fmtCompact,
} from "@/lib/data/reports";

/* ---------- разбор по семействам атак ---------- */
function FamilyDetails({ model, nested = false }: { model: IntrusionLabModel; nested?: boolean }) {
  const fam = model.by_family ?? [];
  const rare = fam.filter((f) => f.is_rare).map((f) => ({ ...f, pct: f.rate * 100 }));
  const other = fam.filter((f) => !f.is_rare).map((f) => ({ ...f, pct: f.rate * 100 }));
  if (!fam.length) {
    return (
      <>
        <SectionTitle>Разбор по семействам</SectionTitle>
        <p className="text-sm text-slate-500 mt-4">Для этой модели детализация по семействам не сохранена.</p>
      </>
    );
  }
  return (
    <>
      <SectionTitle>Что именно ловит модель · при её настроенном пороге</SectionTitle>
      <div className={nested ? "grid gap-6 mt-4" : "grid lg:grid-cols-2 gap-6 mt-4"}>
        <div>
          <p className="text-xs text-rose-500 font-semibold mb-1">Редкие атаки — доля пойманных (recall)<span data-chart-download-slot="" /></p>
          <ResponsiveContainer width="100%" height={Math.max(180, rare.length * 36)}>
            <BarChart data={rare} layout="vertical" margin={{ left: 10 }}>
              <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
              <YAxis dataKey="family" type="category" width={150} tick={{ fontSize: 11 }} />
              <Tooltip
                contentStyle={{ fontSize: 12, borderRadius: 12 }}
                formatter={(v: number, _n: string, p: { payload?: { flagged: number; n: number } }) =>
                  [`${v.toFixed(1)}% (${fmtInt(p.payload?.flagged)} из ${fmtInt(p.payload?.n)})`, "recall"]}
              />
              <Bar dataKey="pct" radius={[0, 8, 8, 0]} fill="#f43f5e" />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div>
          <p className="text-xs text-slate-500 font-semibold mb-1">Остальной трафик — доля ложных тревог<span data-chart-download-slot="" /></p>
          <ResponsiveContainer width="100%" height={Math.max(180, other.length * 36)}>
            <BarChart data={other} layout="vertical" margin={{ left: 10 }}>
              <XAxis type="number" tick={{ fontSize: 11 }} unit="%" />
              <YAxis dataKey="family" type="category" width={150} tick={{ fontSize: 11 }} />
              <Tooltip
                contentStyle={{ fontSize: 12, borderRadius: 12 }}
                formatter={(v: number, _n: string, p: { payload?: { flagged: number; n: number } }) =>
                  [`${v.toFixed(3)}% (${fmtInt(p.payload?.flagged)} из ${fmtInt(p.payload?.n)})`, "ложные тревоги"]}
              />
              <Bar dataKey="pct" radius={[0, 8, 8, 0]} fill="#f59e0b" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </>
  );
}

/* ---------- состав данных ---------- */
function FamilyDistribution({ families, model }: { families: IntrusionReport["eda"]["families"]; model?: IntrusionLabModel }) {
  return (
    <Card>
      <SectionTitle>Состав трафика (лог-шкала)</SectionTitle>
      <ResponsiveContainer width="100%" height={Math.max(260, families.length * 26)}>
        <BarChart data={families} layout="vertical" margin={{ left: 10, right: 16 }}>
          <XAxis type="number" scale="log" domain={[1, "auto"]} allowDataOverflow tick={{ fontSize: 11 }} tickFormatter={(v: number) => fmtCompact(v)} />
          <YAxis dataKey="family" type="category" width={150} tick={{ fontSize: 11 }} />
          <Tooltip contentStyle={{ fontSize: 12, borderRadius: 12 }} formatter={(v: number) => fmtInt(v)} />
          <Bar dataKey="n" radius={[0, 8, 8, 0]}>
            {families.map((f, i) => <Cell key={i} fill={f.is_rare ? "#f43f5e" : "#34d399"} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      <p className="text-[11px] text-slate-500">Красным — «редкие атаки» (положительный класс), зелёным — всё остальное, включая громкие DoS/DDoS/PortScan.</p>
      {model && <div className="mt-5 border-t border-border pt-5"><FamilyDetails model={model} nested /></div>}
    </Card>
  );
}

/* Adapt only values from the same lab model; no second report or cross-run joins. */
function insightModel(model: IntrusionLabModel): BinaryModel | undefined {
  const ev = model.test, cm = ev.confusion_matrix;
  if (!cm || cm.length !== 2 || cm.some(row => row.length !== 2 || row.some(v=>!Number.isFinite(v) || v<0))) return undefined;
  const [[tn, fp], [fn, tp]] = cm;
  const curve = ev.probability?.[1];
  const rows = (curve?.thresholds ?? []).filter(r => typeof r.threshold === "number" && r.threshold >= 0 && r.threshold <= 1 && [r.tp,r.fp,r.fn,r.tn].every(v => typeof v === "number" && Number.isFinite(v))).sort((a,b) => Number(a.threshold)-Number(b.threshold));
  const m = ev.metrics;
  return { name: model.name, threshold: ev.threshold ?? ev.thresholds?.[1] ?? .5,
    is_baseline: model.is_baseline ?? /^Baseline/i.test(model.name),
    is_best: false, metrics: m, pr_auc: m.pr_auc_trapezoid ?? curve?.pr_auc_trapezoid ?? m.pr_auc,
    roc_auc: m.roc_auc ?? curve?.roc_auc, confusion_counts: {tn,fp,fn,tp},
    sweep: { thresholds: rows.map(r=>r.threshold), tp:rows.map(r=>r.tp), fp:rows.map(r=>r.fp), fn:rows.map(r=>r.fn), tn:rows.map(r=>r.tn) },
    feature_importance: model.feature_importance ?? [], by_family:model.by_family ?? [] } as unknown as BinaryModel;
}

/* ---------- страница ---------- */
export default function IntrusionPage() {
  const lab = useScenarioLab();
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [thr, setThr] = useState<number | null>(null);
  const labReport = lab?.report;
  if (lab?.error) return <div className="space-y-3"><ReportError message={lab.error}/><button type="button" className="text-primary-500 underline text-xs" onClick={lab.reload}>Повторить загрузку lab.json</button></div>;
  if (!labReport) return <ReportSkeleton />;
  const report = (labReport as typeof labReport & { intrusion?: Pick<IntrusionReport,"meta"|"eda"> }).intrusion;
  const choices = intrusionChoices(labReport);
  const runs = choices.map(intrusionRun);
  const selected = runs.find(r => r.choice.name === selectedName) ?? runs.find(r => r.best && !r.baseline) ?? runs[0];
  if (!selected) return <ReportError message="В lab.json нет доступных моделей." />;
  const labModel = selected.choice.lab;
  const model = insightModel(labModel);
  const nativeInsights = labModel.origin === "notebook";
  const showFamilyDetails = nativeInsights || !!labModel.by_family?.length;
  const families = report?.eda?.families;
  const counts = model ? (thr === null || !model.sweep?.thresholds?.length ? model.confusion_counts : countsAt(model.sweep, thr)) : undefined;
  const d = counts && thr !== null ? derive(counts) : undefined;
  const v = selected.values;
  const n = report?.meta.narrative;
  const nr = n as unknown as Record<string, string> | undefined;
  const select = (name: string) => { setSelectedName(name); setThr(null); lab?.choose(null); };
  const val = (key: string) => intrusionFormat(key, v[key]);
  const testSize = counts ? counts.tp + counts.fp + counts.fn + counts.tn : labModel.split_counts?.test?.reduce((a,b)=>a+b,0);
  const models = runs.flatMap(r => {const m=insightModel(r.choice.lab);return m && Number.isFinite(m.metrics.mcc) && Number.isFinite(m.pr_auc) ? [{...m,is_best:r.best}] : [];});

  return (
    <div className="space-y-6 min-w-0" data-export-model={labModel.name} data-export-threshold={thr ?? undefined}>
      <HeroCard
        kicker={report?.meta.title ?? "Network Intrusion · редкие атаки"}
        title={selected.choice.name}
        badges={[
          ...(selected.best ? [{ text: "best · val", tone: "success" as const }] : []),
          ...(selected.baseline ? [{ text: "baseline", tone: "danger" as const }] : []),
        ]}
        value={d ? fmtNum(d.mcc, 4) : val("mcc")}
        valueLabel="MCC"
        subtitle={report?.meta.subtitle ?? "Сильный дисбаланс · MCC и PR-AUC"}
        side={<Badge tone="info">PR-AUC {val("pr_auc")}</Badge>}
      />
      <div className="flex flex-wrap gap-2">
        {report && <><Badge>{report.meta.dataset}</Badge><Badge>{fmtCompact(report.meta.n_samples)} потоков после дедупликации</Badge><Badge tone="info">{report.meta.n_features} признаков потока</Badge></>}
        <Badge>lab.json · test</Badge>
        {testSize != null && <Badge>Test · {fmtInt(testSize)} потоков</Badge>}
        {labModel.origin === "existing_lab" && <Badge>Ранее рассчитанный эксперимент</Badge>}
      </div>
      <DatasetSplit sizes={labModel.origin==="existing_lab"?modelSplit(labModel.split_counts):reportSplit(labReport)} attribute="Признаков" value={labModel.origin==="existing_lab"?undefined:report?.meta.n_features} source={labModel.origin==="existing_lab"?"Разбиение ранее рассчитанной модели (если сохранено)":"lab.json"}/>
      <IntrusionModelSelector runs={runs} selected={selected} onSelect={select} />
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <MetricTile label="MCC" value={d ? fmtNum(d.mcc, 4) : val("mcc")} tone="text-emerald-500" hint="Использует все четыре клетки confusion matrix" />
        <MetricTile label="PR-AUC" value={val("pr_auc")} hint="Площадь под precision–recall по трапециям; для константного ранжирования AP равен prevalence" />
        <MetricTile label="Recall (редкие)" value={d ? fmtPct(d.recall) : val("recall")} />
        <MetricTile label="Precision" value={d ? fmtPct(d.precision) : val("precision")} />
        <MetricTile label="F1" value={d ? fmtNum(d.f1, 4) : val("f1")} />
        <MetricTile label="Ложных тревог" value={d ? fmtPct(d.fpr, 4) : val("fpr")} tone="text-amber-500" hint="FPR: доля обычных потоков, помеченных как атака" />
        <MetricTile label="Balanced acc." value={d ? fmtPct((d.recall + d.specificity) / 2) : val("balanced_accuracy")} />
        <MetricTile label="ROC-AUC" value={val("roc_auc")} hint="Может выглядеть высоким при сильном дисбалансе" />
        <MetricTile label="Accuracy" value={d ? fmtPct(d.accuracy, 3) : val("accuracy")} hint="Почти не отличает baseline от модели" />
        <MetricTile label="FP / FN" value={counts ? `${fmtInt(counts.fp)} / ${fmtInt(counts.fn)}` : `${val("fp")} / ${val("fn")}`} />
        {v.ap != null && <MetricTile label="Average Precision" value={val("ap")} />}
        {v.brier_score != null && <MetricTile label="Brier Score" value={val("brier_score")} />}
        {v.brier_skill_score != null && <MetricTile label="Brier Skill Score" value={val("brier_skill_score")} />}
      </div>

      <IntrusionComparisonTable runs={runs} selected={selected.choice.name} onSelect={select} />
      <CyberThreatObservatory raw={(labReport as typeof labReport & {event_explorer?:unknown}).event_explorer} expected={labReport.split_sizes?.test??labReport.split_counts.test?.reduce((a,b)=>a+b,0)??0} modelName={labModel.name} onModel={select} />

      {nativeInsights && model && counts && <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 [&>*]:min-w-0">
        {model.sweep?.thresholds?.length && v.threshold != null ? <IntrusionThresholdPanel model={model} thr={thr} onThr={setThr} counts={counts} /> : null}
        <div className="space-y-5"><BinaryConfusion counts={counts} posLabel="редкая атака" negLabel="трафик" /><IntrusionAlertCard counts={counts} /></div>
      </div>}
      <LabDashboard key={`intrusion-${labModel.name}`} task="network_intrusion" heading="Network Intrusion" initialModel={labModel.name} embedded intrusionView={{ onSelect: select, allowedNames: choices.map(choice => choice.name), customConfusion: !!(nativeInsights && counts) }} />
      {!families?.length && showFamilyDetails && <Card><FamilyDetails model={labModel} /></Card>}
      <h2 className="text-base font-semibold">Состав трафика и сравнение моделей · lab.json</h2>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 [&>*]:min-w-0">
        {families?.length ? <FamilyDistribution families={families} model={showFamilyDetails ? labModel : undefined} /> : null}
        <IntrusionModelComparison models={models} selectedName={labModel.name} />
      </div>
      <section className="space-y-5">
        <h2 className="text-base font-semibold">Данные, методология и Spark · lab.json</h2>
        {report?.meta.spark && <SparkRunCard spark={report.meta.spark} />}
        {n && report && <NarrativeCard items={[
          { title: "Данные", text: n.context }, { title: "Метрика", text: n.why_hero },
          { title: "Почему не accuracy", text: n.why_not_accuracy }, { title: "Почему не ROC-AUC", text: nr?.why_not_roc_auc ?? "" },
          { title: "Способы против дисбаланса", text: nr?.imbalance_methods ?? "" }, { title: "Вывод", text: n.main_conclusion },
          { title: "Разбиение", text: report.meta.split_note },
        ]} rules={n.rules} />}
        {!(n&&report)&&<NarrativeCard items={[{title:"Данные",text:"Сетевые потоки: задача обнаружения редких атак на фоне обычного трафика."},{title:"Метрика",text:"MCC использует все клетки матрицы ошибок. Recall показывает долю пойманных редких атак; FPR — долю ложных тревог среди обычных потоков."},{title:"Разбиение",text:labModel.origin==="existing_lab"?"Ранее рассчитанный эксперимент; разбиение показано только при наличии сохранённых данных.":labReport.split_note}]} rules={{mcc:"MCC — основная метрика",fpr:"FPR — ложные тревоги",recall:"Recall — обнаружение редких атак"}}/>}
        {!report && <p className="text-xs text-slate-500">Для статистики атак и Spark запустите обновлённый notebook до последней ячейки. Старый lab.json остаётся доступен.</p>}
      </section>
    </div>
  );
}
