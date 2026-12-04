"use client";
import type { ReactNode } from "react";
import { ScenarioLabProvider, useScenarioLab, findLabModel } from "./ScenarioLabContext";
import { LabDashboard } from "./LabDashboard";
import { ModernLabDashboard, isModernLabTask } from "./ModernLabDashboard";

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
  return isModernLabTask(task) ? <ModernLabDashboard task={task} heading={heading} /> : <LabDashboard task={task} heading={heading} />;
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
  children,
}: {
  task: string;
  heading: string;
  name: string;
  children?: ReactNode;
}) {
  const lab = useScenarioLab();
  const report = lab?.report;
  const matched = report ? findLabModel(report, name) : undefined;
  const selected =
    lab?.chosen ?? matched?.name ?? report?.best_model ?? report?.models[0]?.name ?? name;
  if (!selected) return null;

  return (
    <section className="space-y-5 pt-4 border-t border-border">
      <h2 className="text-xl font-bold">Дополнительные модели, метрики и графики</h2>
      <p className="text-xs text-slate-500">
        {report ? (
          <>Отдельный эксперимент lab.json: <b>{selected}</b>. Результаты lab.json показываются отдельно от исходного report.json: параметры, выборки и пороги могут отличаться.</>
        ) : (
          <>Дополнительные модели, метрики и графики загружаются из отдельного lab.json.</>
        )}
      </p>
      {children}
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
