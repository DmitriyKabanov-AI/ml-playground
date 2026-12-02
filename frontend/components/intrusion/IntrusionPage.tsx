"use client";
import { AllMetrics, OriginalMetrics, useScenarioLab } from "@/components/classification/ScenarioLabContext";
import { LabDashboard } from "@/components/classification/LabDashboard";
import { Disclosure } from "@/components/classification/Disclosure";
import { IntrusionModelSelector, IntrusionComparisonTable, intrusionChoices, intrusionRun, intrusionFormat, type Source } from "./IntrusionModels";
import { useState } from "react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell,
} from "@/components/classification/charts/ScenarioCharts";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import {
  HeroCard, MetricTile, NarrativeCard, SparkRunCard, ImportanceCard,
  BinaryConfusion, SectionTitle, ReportError, ReportSkeleton,
} from "@/components/classification/original/reportUi";
import {
  IntrusionThresholdPanel, IntrusionAlertCard, IntrusionPrecisionRecallCard, IntrusionModelComparison,
} from "@/components/intrusion/IntrusionInsights";
import {
  IntrusionReport, BinaryModel, REPORT_SLUGS, useReport, countsAt, derive,
  fmtPct, fmtNum, fmtInt, fmtCompact,
} from "@/lib/data/reports";

/* ---------- разбор по семействам атак ---------- */
function FamilyCard({ model }: { model: BinaryModel }) {
  const fam = model.by_family ?? [];
  const rare = fam.filter((f) => f.is_rare).map((f) => ({ ...f, pct: f.rate * 100 }));
  const other = fam.filter((f) => !f.is_rare).map((f) => ({ ...f, pct: f.rate * 100 }));
  if (!fam.length) {
    return (
      <Card>
        <SectionTitle>Разбор по семействам</SectionTitle>
        <p className="text-sm text-slate-500 mt-4">Для baseline детализация по семействам не рассчитывается.</p>
      </Card>
    );
  }
  return (
    <Card>
      <SectionTitle>Что именно ловит модель · при её настроенном пороге</SectionTitle>
      <div className="grid lg:grid-cols-2 gap-6 mt-4">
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
    </Card>
  );
}

/* ---------- состав данных ---------- */
function FamilyDistribution({ families }: { families: IntrusionReport["eda"]["families"] }) {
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
    </Card>
  );
}

/* ---------- страница ---------- */
export default function IntrusionPage() {
  const { report, error } = useReport<IntrusionReport>(REPORT_SLUGS.intrusion);
  const lab = useScenarioLab();
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [preferred, setPreferred] = useState<Source>("report");
  const [thr, setThr] = useState<number | null>(null);

  if (error) return <ReportError message={error} />;
  if (!report) return <ReportSkeleton />;

  const models = report.models;
  const labReport = lab?.report ?? null;
  const choices = intrusionChoices(models, labReport);
  const runs = choices.map(choice => intrusionRun(choice, preferred, report.meta.spark?.timings));
  const selected = runs.find(r => r.choice.name === selectedName) ?? runs.find(r => r.best && !r.baseline) ?? runs[0];
  if (!selected) return <ReportError message="В отчётах нет доступных моделей." />;
  const model = selected.source === "report" ? selected.choice.original : undefined;
  const labModel = selected.source === "lab" ? selected.choice.lab : undefined;
  const counts = model ? (thr === null || !model.sweep?.thresholds?.length ? model.confusion_counts : countsAt(model.sweep, thr)) : undefined;
  const d = counts ? derive(counts) : undefined;
  const v = selected.values;
  const n = report.meta.narrative;
  const nr = n as unknown as Record<string, string>;
  const ts = report.meta.target_stats;
  const select = (name: string) => { setSelectedName(name); setThr(null); lab?.choose(null); };
  const selectLab = (name: string) => { setPreferred("lab"); select(name); };
  const hasOverlap = choices.some(choice => choice.original && choice.lab);
  const currentThreshold = model ? (thr ?? model.threshold) : v.threshold;
  const val = (key: string) => intrusionFormat(key, v[key]);
  const allMetrics = model && d && counts ? { ...d, ...counts, threshold: currentThreshold, roc_auc: model.roc_auc, pr_auc: model.pr_auc } : {};

  return (
    <div className="space-y-6 min-w-0">
      <HeroCard
        kicker={report.meta.title}
        title={selected.choice.name}
        badges={[
          ...(selected.best ? [{ text: "best · val", tone: "success" as const }] : []),
          ...(selected.baseline ? [{ text: "baseline", tone: "danger" as const }] : []),
        ]}
        value={d ? fmtNum(d.mcc, 4) : val("mcc")}
        valueLabel="MCC"
        subtitle={report.meta.subtitle}
        side={<Badge tone="info">PR-AUC {val("pr_auc")}</Badge>}
      />
      <div className="flex flex-wrap gap-2">
        <Badge>{report.meta.dataset}</Badge>
        <Badge>{fmtCompact(report.meta.n_samples)} потоков после дедупликации</Badge>
        <Badge tone="info">{report.meta.n_features} признаков потока</Badge>
        <Badge>{selected.source}.json · test</Badge>
        {selected.source === "lab" && labReport?.split_sizes?.test != null && <Badge>Test · {fmtInt(labReport.split_sizes.test)} потоков</Badge>}
      </div>

      <IntrusionModelSelector runs={runs} selected={selected} onSelect={select} />
      {hasOverlap && <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-500">Источник для моделей, присутствующих в обоих отчётах:</span>
        {(["report", "lab"] as const).map(source => <button type="button" key={source} aria-pressed={preferred === source} onClick={() => { setPreferred(source); setThr(null); }} className={`rounded-lg border px-3 py-1.5 font-medium transition-colors ${preferred === source ? "border-indigo-500 bg-indigo-500/10 text-indigo-500" : "border-border hover:border-indigo-500/50"}`}>{source}.json</button>)}
        <span className="text-slate-500">Если модели нет в выбранном отчёте, используется доступный.</span>
      </div>}
      {!labReport && <p className="text-xs text-slate-500">{lab?.error ? <>Расширенный отчёт недоступен ({lab.error}). <button type="button" className="text-primary-500 underline" onClick={lab.reload}>Повторить</button></> : "Загрузка расширенных моделей…"}</p>}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <MetricTile label="MCC" value={d ? fmtNum(d.mcc, 4) : val("mcc")} tone="text-emerald-500" hint="Использует все четыре клетки confusion matrix" />
        <MetricTile label="PR-AUC" value={val("pr_auc")} hint="Площадь под precision–recall; baseline = prevalence" />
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

      {model && counts && <>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 [&>*]:min-w-0">
          {model.sweep?.thresholds?.length ? <IntrusionThresholdPanel model={model} thr={thr} onThr={setThr} counts={counts} /> : <Card><SectionTitle>Настройка чувствительности</SectionTitle><p className="text-xs text-slate-500 mt-3">В отчёте нет пороговой кривой для этой модели.</p></Card>}
          <div className="space-y-5"><BinaryConfusion counts={counts} posLabel="редкая атака" negLabel="трафик" /><IntrusionAlertCard counts={counts} /></div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 [&>*]:min-w-0">
          <IntrusionPrecisionRecallCard model={model} prevalence={ts.prevalence_test ?? ts.prevalence} counts={counts} />
          <ImportanceCard items={model.feature_importance} />
        </div>
        <FamilyCard model={model} />
      </>}

      {labModel && <>
        <LabDashboard key={`intrusion-${labModel.name}`} task="network_intrusion" heading="Network Intrusion" initialModel={labModel.name} embedded intrusionView={{ onSelect: selectLab }} />
      </>}
      <h2 className="text-base font-semibold">Состав трафика и сравнение исходных моделей · report.json</h2>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 [&>*]:min-w-0">
        <FamilyDistribution families={report.eda.families} />
        <IntrusionModelComparison models={models} selectedName={model?.name ?? ""} />
      </div>
      {model && counts && <Disclosure title="Все рассчитанные метрики · report.json" description="Исходные показатели, результаты по классам и сохранённые пороги." render={() => <OriginalMetrics exactModel originalModel={model as unknown as Record<string, unknown>} name={model.name} values={allMetrics} />} />}
      {labModel && <Disclosure title="Все рассчитанные метрики · lab.json" description="Полные показатели test и validation, включая вероятностные метрики и сведения об обучении." render={() => <AllMetrics labModel={labModel} />} />}
      <Disclosure title="Данные, методология и Spark · report.json" description="Исходная статистика, этапы расчёта и пояснения к оценке редких атак." render={() => <>
        <SparkRunCard spark={report.meta.spark} />
        <NarrativeCard items={[
          { title: "Данные", text: n.context }, { title: "Метрика", text: n.why_hero },
          { title: "Почему не accuracy", text: n.why_not_accuracy }, { title: "Почему не ROC-AUC", text: nr.why_not_roc_auc },
          { title: "Способы против дисбаланса", text: nr.imbalance_methods }, { title: "Вывод", text: n.main_conclusion },
          { title: "Разбиение", text: report.meta.split_note },
        ]} rules={n.rules} />
      </>} />
    </div>
  );
}
