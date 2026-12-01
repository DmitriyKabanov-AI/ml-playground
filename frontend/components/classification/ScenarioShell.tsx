"use client";
import type { ReactNode } from "react";
import { ScenarioLabProvider, useScenarioLab, findLabModel } from "./ScenarioLabContext";
import { LabDashboard } from "./LabDashboard";

function ScenarioContent({
  task,
  heading,
  children,
}: {
  task: string;
  heading: string;
  children?: ReactNode;
}) {
  // Existing scenario pages remain the primary interface. Choosing an
  // additional model updates the lab metrics/charts below; it never replaces
  // the original page or its controls.
  if (children) return <>{children}</>;
  return <LabDashboard task={task} heading={heading} />;
}

export function ScenarioShell({
  task,
  heading,
  children,
}: {
  task: string;
  heading: string;
  children?: ReactNode;
}) {
  return (
    <ScenarioLabProvider task={task}>
      <ScenarioContent task={task} heading={heading}>
        {children}
      </ScenarioContent>
    </ScenarioLabProvider>
  );
}

export function OriginalExtraGraphs({
  task,
  heading,
  name,
}: {
  task: string;
  heading: string;
  name: string;
}) {
  const lab = useScenarioLab();
  if (!lab?.report) return null;

  const matched = findLabModel(lab.report, name);
  const selected =
    lab.chosen ?? matched?.name ?? lab.report.best_model ?? lab.report.models[0]?.name;
  if (!selected) return null;

  return (
    <section className="space-y-5 pt-4 border-t border-border">
      <h2 className="text-xl font-bold">Дополнительные модели, метрики и графики</h2>
      <p className="text-xs text-slate-500">
        Отдельный эксперимент lab.json: <b>{selected}</b>. Результаты lab.json
        показываются отдельно от исходного report.json: параметры, выборки и
        пороги могут отличаться.
      </p>
      <LabDashboard
        key={`${task}-${selected}`}
        task={task}
        heading={heading}
        initialModel={selected}
        embedded
      />
    </section>
  );
}
