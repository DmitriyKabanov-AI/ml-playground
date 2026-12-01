"use client";
import { ScenarioShell, OriginalExtraGraphs } from "@/components/classification/ScenarioShell";
import { ExtendedModelChoices, OriginalMetrics } from "@/components/classification/ScenarioLabContext";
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
import { useJson } from "@/lib/data/loader";
import { metricsFromModel, modelsFromReport } from "@/lib/data/normalize";
import { useIrisData } from "@/lib/data/iris";

export default function IrisPage() {return <ScenarioShell task="iris" heading="Iris"><IrisOriginal/></ScenarioShell>;}
function IrisOriginal() {
  const { selectedModel, setSelectedModel } = useAppStore();
  const { data: report, loading: rl, error: rErr } = useJson<any>("classification/iris/report.json");
  // FIX: теперь useIrisData возвращает error — не застрянем в skeleton
  const { iris, loading: il, error: iErr } = useIrisData();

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

  // FIX: различаем ошибки report.json и results.json
  if (rErr || iErr) {
    return (
      <Card>
        <p className="text-rose-500">
          Ошибка загрузки артефакта: {rErr ?? iErr}
        </p>
      </Card>
    );
  }

  if (rl || il || !report || !iris) {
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

      <div className="space-y-2"><p className="text-xs text-slate-500">Исходный демонстрационный симулятор на точках Iris; не является инференсом выбранной модели. Для сравнения новых моделей используй переключатели расширенных моделей.</p><IrisLiveSimulator data={iris.points} /></div>
      <OriginalExtraGraphs task="iris" heading="Iris" name={currentModel?.name ?? ""}>
        <ExtendedModelChoices active={currentModel?.name ?? undefined}/>
        <OriginalMetrics
          originalModel={currentModel}
          name={currentModel?.name ?? ""}
          values={{ ...currentModel?.metrics, ...metrics }}
        />
      </OriginalExtraGraphs>
    </div>
  );
}
