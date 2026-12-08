"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Card, CardTitle } from "@/components/ui/Card";
import type { Report, Model } from "./labTypes";
import { registerLoadedLab } from "@/lib/reportExportState";
import { flightReportFromLab } from "../flights/flightLabSnapshot";

type State = {
  report: Report | null;
  error: string | null;
  reload: () => void;
  chosen: string | null;
  choose: (name: string | null) => void;
  url: string;
};

const Context = createContext<State | null>(null);

export function ScenarioLabProvider({ task, children }: { task: string; children: ReactNode }) {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [chosen, choose] = useState<string | null>(null);
  const url = `/artifacts/classification/${task}/lab.json`;

  useEffect(() => {
    const controller = new AbortController();
    setReport(null);
    setError(null);

    let busy = false;
    let loaded = false;
    let revision: string | null = null;
    let generation: string | null = null;
    const fingerprint = (response: Response) => {
      const etag = response.headers.get("etag")?.replace(/^W\//, "");
      const modified = response.headers.get("last-modified");
      return etag ?? modified ?? null;
    };
    async function refresh(probe: boolean) {
      if (busy || controller.signal.aborted) return;
      busy = true;
      try {
        if (probe && revision) {
          try {
            const head = await fetch(`${url}?revision=1`, { method: "HEAD", cache: "no-store", signal: controller.signal });
            if (head.ok && fingerprint(head) === revision) return;
          } catch { if (controller.signal.aborted) return; }
        }
        const response = await fetch(url, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const value = await response.json() as Report;
        if (controller.signal.aborted) return;
        if (value.schema_version !== 1 || value.task !== task || !value.models?.length ||
            !value.classes?.length || !value.models.every(model => model.test?.metrics && model.validation?.metrics)) {
          throw new Error("Несовместимый lab.json");
        }
        if (task === "flight_delays") flightReportFromLab(value);
        const nextRevision = fingerprint(response);
        const nextGeneration = value.generated_at;
        if (!loaded || nextRevision !== revision || nextGeneration !== generation || !nextGeneration) {
          setReport(value);
        }
        revision = nextRevision;
        generation = nextGeneration;
        loaded = true;
        setError(null);
      } catch (reason: unknown) {
        if (!controller.signal.aborted && !loaded) setError(reason instanceof Error ? reason.message : String(reason));
        // A failed refresh never substitutes stale fields or a second report.
      } finally { busy = false; }
    }
    void refresh(false);
    const timer = window.setInterval(() => { if (!document.hidden) void refresh(true); }, 30_000);
    const onVisible = () => { if (!document.hidden) void refresh(true); };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [url, attempt]);

  useEffect(() => {
    if (report) return registerLoadedLab(task, url, report);
  }, [task, url, report]);

  return (
    <Context.Provider
      value={{ report, error, reload: () => setAttempt((value) => value + 1), chosen, choose, url }}
    >
      {children}
    </Context.Provider>
  );
}

export function useScenarioLab() {
  return useContext(Context);
}

export function findLabModel(
  report: Report | null | undefined,
  name: string | undefined,
): Model | undefined {
  if (!report || !name) return undefined;
  const direct = report.models.find((model) => model.name === name);
  if (direct) return direct;

  // Explicit aliases used by the original Iris report.
  const aliases: Record<string, string> = {
    LogReg: "Logistic Regression",
    RandomForest: "Random Forest",
    GradBoost: "Gradient Boosting",
  };
  return report.task === "iris"
    ? report.models.find((model) => model.name === aliases[name])
    : undefined;
}

export function ExtendedModelChoices({
  active,
  onSelect,
}: {
  active?: string;
  onSelect?: (name: string) => void;
}) {
  const state = useScenarioLab();
  if (!state) return null;

  if (!state.report) {
    return (
      <p className="text-xs text-slate-500">
        {state.error ? (
          <>
            Расширенные модели пока недоступны ({state.error}). Выполни экспорт lab.json.{" "}
            <button className="text-primary-500 underline" onClick={state.reload}>Повторить</button>
          </>
        ) : (
          "Загрузка расширенных моделей…"
        )}
      </p>
    );
  }

  const selectedName = state.chosen ?? (active ? findLabModel(state.report, active)?.name : undefined) ?? state.report.best_model ?? undefined;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500">
          Дополнительно обученные модели · {state.report.models.length} кандидатов из lab.json
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {state.report.models.map((model) => {
          const isActive = selectedName === model.name;
          return (
            <button
              type="button"
              key={model.name}
              aria-pressed={isActive}
              onClick={() => {
                state.choose(model.name);
                onSelect?.(model.name);
              }}
              className={`px-4 py-2 rounded-xl text-sm font-medium border transition-all ${
                isActive
                  ? "bg-indigo-500 text-white border-indigo-500 shadow-lg shadow-indigo-500/30"
                  : "border-border text-slate-500 hover:border-indigo-500/50"
              }`}
            >
              {model.name}
              {model.name === state.report?.best_model && (
                <span className="ml-2 text-[10px] opacity-80">best · val</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Keep every scalar value from the exported JSON visible, including explicit nulls.
export function metricEntries(values: Record<string, unknown> | null | undefined) {
  return Object.entries(values ?? {}).filter(
    ([, value]) => value === null || typeof value === "number" || typeof value === "boolean",
  );
}

function fmt(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Number.isInteger(value) && Math.abs(value) > 1
      ? value.toLocaleString("ru-RU")
      : value.toFixed(5);
  }
  return typeof value === "boolean" ? String(value) : "—";
}

function MetricSet({ heading, values }: { heading: string; values: Record<string, unknown> }) {
  const entries = metricEntries(values);
  if (!entries.length) return null;
  return (
    <div className="space-y-3">
      <h4 className="text-sm font-semibold">{heading} · {entries.length}</h4>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {entries.map(([key, value]) => (
          <Card key={key} className="!p-3" title={key}>
            <CardTitle className="!normal-case !tracking-normal break-words">{key.replace(/_/g, " ")}</CardTitle>
            <p className="text-lg font-bold font-mono mt-1">{fmt(value)}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}

function ClassTable({
  rows,
  classes,
  heading = "Все метрики по классам / меткам",
}: {
  rows: Record<string, unknown>[];
  classes: string[];
  heading?: string;
}) {
  if (!rows.length) return null;
  const keys = Array.from(new Set(rows.flatMap((row) => metricEntries(row).map(([key]) => key))));
  if (!keys.length) return null;
  return (
    <Card>
      <CardTitle>{heading}</CardTitle>
      <div className="overflow-x-auto mt-3">
        <table className="w-full text-xs">
          <thead>
            <tr>
              <th className="text-left p-2">Класс / метка</th>
              {keys.map((key) => <th key={key} className="p-2 whitespace-nowrap">{key}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index} className="border-t border-border">
                <td className="p-2 whitespace-nowrap">{classes[index] ?? index}</td>
                {keys.map((key) => (
                  <td key={key} className="p-2 text-right font-mono">{fmt(row[key])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function SavedMetricGroups({
  value,
  prefix,
  depth = 0,
}: {
  value: Record<string, unknown>;
  prefix: string;
  depth?: number;
}) {
  return (
    <>
      <MetricSet heading={prefix} values={value} />
      {depth < 3 && Object.entries(value)
        .filter(([, child]) => isRecord(child))
        .map(([key, child]) => (
          <SavedMetricGroups key={key} value={child as Record<string, unknown>} prefix={`${prefix} / ${key}`} depth={depth + 1} />
        ))}
    </>
  );
}

function OriginalSavedMetrics({ model }: { model: Record<string, unknown> }) {
  const groups = ["metrics", "fixed_05", "val_best", "at_f_thresholds", "confusion_counts", "roc_auc_per_class"];
  const per = model.per_class;
  const classes = isRecord(per)
    ? Object.keys(per)
    : Array.isArray(per)
      ? per.map((row, index) => isRecord(row) ? String(row.class ?? row.label ?? index) : String(index))
      : [];
  const rows = isRecord(per)
    ? Object.values(per).filter(isRecord)
    : Array.isArray(per)
      ? per.filter(isRecord)
      : [];

  return (
    <>
      <MetricSet heading="lab.json · сохранённые скалярные показатели" values={model} />
      {groups.map((key) => isRecord(model[key])
        ? <SavedMetricGroups key={key} value={model[key] as Record<string, unknown>} prefix={`lab.json · ${key}`} />
        : null)}
      {rows.length > 0 && (
        <ClassTable heading="lab.json · метрики по классам" classes={classes} rows={rows} />
      )}
    </>
  );
}

export function AllMetrics({
  values,
  heading = "Все рассчитанные метрики",
  labModel,
  testOnly = false,
  children,
}: {
  values?: Record<string, unknown>;
  heading?: string;
  labModel?: Model;
  split?: "test" | "validation";
  testOnly?: boolean;
  children?: ReactNode;
}) {
  const state = useScenarioLab();
  const classes = state?.report?.classes ?? [];
  const test = labModel?.test;
  const validation = testOnly ? undefined : labModel?.validation;
  const modelStats = labModel
    ? {
        train_rows: labModel.train_rows,
        train_seconds: labModel.train_seconds,
        inference_rows: labModel.inference_rows,
        inference_seconds: labModel.inference_seconds,
        ...Object.fromEntries((labModel.cv_scores ?? []).map((score, index) => [`cv_fold_${index + 1}`, score])),
      }
    : undefined;

  return (
    <div className="space-y-5">
      <p className="text-xs text-slate-500">
        Все числовые показатели, сохранённые в отчётах. «—» означает, что показатель не определён или не рассчитывался.
      </p>
      {values && <MetricSet heading={heading} values={values} />}
      {labModel && (
        <>
          <MetricSet heading={`lab.json · ${labModel.name} · test`} values={test?.metrics ?? {}} />
          <MetricSet heading={`lab.json · ${labModel.name} · validation`} values={validation?.metrics ?? {}} />
          <ClassTable heading="lab.json · test · метрики по классам / меткам" rows={test?.per_class ?? []} classes={classes} />
          <ClassTable heading="lab.json · validation · метрики по классам / меткам" rows={validation?.per_class ?? []} classes={classes} />
          {(test?.probability?.length ?? 0) > 0 && (
            <ClassTable
              heading="lab.json · test · вероятностные метрики по классам (OvR)"
              classes={classes}
              rows={(test?.probability ?? []).map((curve) => ({
                roc_auc: curve.roc_auc,
                average_precision: curve.average_precision,
                pr_auc_trapezoid: curve.pr_auc_trapezoid,
                ks: curve.ks,
                prevalence: curve.prevalence,
              }))}
            />
          )}
          {(validation?.probability?.length ?? 0) > 0 && (
            <ClassTable
              heading="lab.json · validation · вероятностные метрики по классам (OvR)"
              classes={classes}
              rows={(validation?.probability ?? []).map((curve) => ({
                roc_auc: curve.roc_auc,
                average_precision: curve.average_precision,
                pr_auc_trapezoid: curve.pr_auc_trapezoid,
                ks: curve.ks,
                prevalence: curve.prevalence,
              }))}
            />
          )}
          {modelStats && <MetricSet heading="Обучение, инференс и CV" values={modelStats} />}
        </>
      )}
      {children}
    </div>
  );
}

export function OriginalMetrics({
  name,
  values,
  originalModel,
  exactModel = false,
}: {
  name: string;
  exactModel?: boolean;
  values: Record<string, unknown>;
  originalModel?: Record<string, unknown>;
}) {
  const state = useScenarioLab();
  const originalMatch = findLabModel(state?.report, name);
  const selectedName = exactModel ? name : state?.chosen ?? originalMatch?.name ?? state?.report?.best_model ?? name;
  const model = findLabModel(state?.report, selectedName);

  return (
    <div className="space-y-5 rounded-2xl border border-border p-4">
      <h3 className="text-base font-semibold">Все рассчитанные метрики</h3>
      <AllMetrics values={values} heading={`lab.json · ${name} · текущие значения`} labModel={model}>
        {originalModel && <OriginalSavedMetrics model={originalModel} />}
        {model && (
          <p className="text-xs text-slate-500">
            Метрики отображаются из lab.json; параметры,
            выборки и пороги могут отличаться. Выбранная дополнительная модель: {model.name}.
          </p>
        )}
        {!model && (
          <p className="text-xs text-slate-500">
            {state?.report
              ? "Для выбранной исходной модели нет точного соответствия в lab.json; выше показаны все доступные исходные показатели."
              : "Дополнительный отчёт lab.json ещё не загружен."}
          </p>
        )}
      </AllMetrics>
    </div>
  );
}
