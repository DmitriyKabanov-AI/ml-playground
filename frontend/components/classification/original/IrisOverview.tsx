"use client";
import { useMemo } from "react";
import { Card } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { HeroMetric } from "@/components/shared/HeroMetric";
import { MetricsGrid } from "@/components/classification/original/MetricsGrid";
import { ModelSelector } from "@/components/shared/ModelSelector";
import { ConfusionMatrix } from "@/components/shared/ConfusionMatrix";
import { FeatureImportance } from "@/components/classification/original/FeatureImportance";
import { IrisLiveSimulator } from "@/components/iris/IrisLiveSimulator";
import { useAppStore } from "@/lib/store";
import { useScenarioLab } from "@/components/classification/ScenarioLabContext";
import { metricsFromModel, modelsFromReport } from "@/lib/data/normalize";
import type { IrisPoint } from "@/lib/data/iris";

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
// lab.json → points: [{ f: [sl, sw, pl, pw], y, p, split, test }] — the same raw format as the former results.json.
type LabPoint = { f?: unknown; y?: unknown; p?: unknown; split?: unknown; test?: unknown };
function labPoints(raw: unknown, classes: string[]): IrisPoint[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r: LabPoint) => {
    const f = Array.isArray(r?.f) ? r.f : [];
    if (f.length < 4 || !f.slice(0, 4).every(finite) || !finite(r.y)) return [];
    const actual = classes[r.y] ?? String(r.y);
    const predicted = finite(r.p) ? classes[r.p] ?? String(r.p) : actual;
    return [{ sepalLength: f[0], sepalWidth: f[1], petalLength: f[2], petalWidth: f[3], actual, predicted, species: actual, split: r.split, test: r.test === true } as unknown as IrisPoint];
  });
}

export default function IrisOverview() {
  const { selectedModel, setSelectedModel } = useAppStore();
  const state = useScenarioLab(), lab = state?.report;
  const rErr = state?.error;
  // Keep the original display shape, projected from the same canonical lab.
  const report = useMemo<any>(() => lab ? {
    meta: { classes: lab.classes }, headline: { best_model: lab.best_model },
    models: lab.models.map(m => ({ ...m, metrics: m.test.metrics, confusion_matrix: m.test.confusion_matrix,
      is_best: m.name === lab.best_model }))
  } : null, [lab]);
  const points = useMemo(() => labPoints((lab as unknown as {points?:unknown}|null)?.points, lab?.classes??[]), [lab]);

  // Чипы моделей — по убыванию MCC (та же метрика, что в HeroMetric).
  const models = useMemo(() => {
    const list = modelsFromReport(report) ?? [];
    const mccOf = (id: string) => {
      const found = report?.models?.find((m: any) => m.name === id);
      const raw = found ? metricsFromModel(found).mcc : undefined;
      const n = raw == null ? NaN : Number(raw);
      return Number.isFinite(n) ? n : -Infinity;
    };
    return [...list].sort((a, b) => mccOf(b.id) - mccOf(a.id));
  }, [report]);

  // По умолчанию выбираем модель с лучшим MCC (= models[0]),
  // а headline.best_model оставляем как запасной вариант.
  const currentModelId = selectedModel["iris"] ?? report?.headline?.best_model ?? models[0]?.id;
  const currentModel = useMemo(
    () => report?.models?.find((m: any) => m.name === currentModelId) ?? report?.models?.[0],
    [report, currentModelId]
  );
  const metrics = useMemo(() => metricsFromModel(currentModel), [currentModel]);

  if (rErr) {
    return (
      <Card>
        <p className="text-rose-500">
          Ошибка загрузки артефакта: {rErr}
        </p>
      </Card>
    );
  }

  if (!report) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32" />
        <Skeleton className="h-24" />
        <Skeleton className="h-96" />
      </div>
    );
  }

  const labels: string[] = report.meta?.classes ?? [];
  const matrix: number[][] = currentModel?.confusion_matrix ?? [];

  return (
    <div className="space-y-6">
      <HeroMetric
        title="Iris · Многоклассовая классификация"
        model={currentModel?.name ?? ""}
        metricLabel="MCC"
        metricValue={metrics.mcc != null ? Number(metrics.mcc).toFixed(3) : "—"}
        tone="success"
        extra="Сбалансированный датасет, 3 класса по 50 образцов"
      />

      <ModelSelector
        models={models.map((m) => ({ id: m.id, name: m.name }))}
        selected={currentModelId}
        onSelect={(id) => setSelectedModel("iris", id)}
      />

      <MetricsGrid metrics={metrics} />

      <div className="grid lg:grid-cols-2 gap-5">
        <ConfusionMatrix labels={labels} matrix={matrix} />
        <FeatureImportance data={(currentModel?.feature_importance ?? []).map((x: { name: string; value: number }) => ({ feature: x.name, importance: x.value }))} />
      </div>

      <div className="space-y-2"><p className="text-xs text-slate-500">Исходный демонстрационный симулятор на точках Iris; не является инференсом выбранной модели. Для сравнения моделей используй расширенную лабораторию.</p><IrisLiveSimulator data={points} /></div>
    </div>
  );
}
