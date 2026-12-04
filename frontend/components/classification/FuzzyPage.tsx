"use client";

import { ScenarioShell } from "@/components/classification/ScenarioShell";
import { useScenarioLab } from "@/components/classification/ScenarioLabContext";
import { ModernLabDashboard } from "@/components/classification/ModernLabDashboard";
import { Card, CardTitle } from "@/components/ui/Card";
import { Lines } from "@/components/classification/charts/LabCharts";

const TASK = "higgs_fuzzy";
const HEADING = "UCI HIGGS · Fuzzy Classification";

function FuzzyOverview() {
  const state = useScenarioLab();
  const payload = state?.report as any;
  const fuzzy = payload?.fuzzy;
  if (!fuzzy) {
    return (
      <Card>
        <CardTitle>Нечёткие функции принадлежности</CardTitle>
        <p className="text-sm text-slate-500 mt-3">
          Графики membership functions и база правил появятся после выполнения ноутбука 08_fuzzy_higgs.ipynb и экспорта lab.json.
        </p>
      </Card>
    );
  }

  const membershipFunctions = fuzzy.membership_functions ?? [];
  const rules = fuzzy.rules_top ?? [];
  return (
    <div className="space-y-5">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Fuzzy Rule-Based Classification · UCI HIGGS</CardTitle>
            <p className="text-xs text-slate-500 mt-2 max-w-4xl">
              Диагностика сохранённой нечёткой базы правил (не зависит от переключателя модели). Три Gaussian membership functions на признак: low, medium и high. Комбинации образуют {fuzzy.rule_count ?? 27} нечётких правил. Степени принадлежности нормируются по сумме активаций правил.
            </p>
          </div>
          <span className="rounded-xl border border-primary-500/20 bg-primary-500/5 px-3 py-2 text-xs text-primary-500">
            {fuzzy.rule_count ?? 27} fuzzy rules
          </span>
        </div>
        <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-3">
          Важно: fuzzy membership degrees — степени поддержки классов, а не откалиброванные вероятности. ROC-AUC и PR-AUC здесь оценивают ранжирование по степени принадлежности.
        </p>
      </Card>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 [&>*]:min-w-0">
        {membershipFunctions.map((item: any) => (
          <Lines
            key={item.feature}
            name={`Функции принадлежности · ${item.feature}`}
            data={item.points ?? []}
            x="x"
            keys={["low", "medium", "high"]}
          />
        ))}
      </div>
      <Card>
        <CardTitle>Наиболее активные нечёткие правила · train</CardTitle>
        <div className="overflow-x-auto mt-3">
          <table className="w-full text-xs">
            <thead>
              <tr>
                {["Правило", "Сочетание условий", "Поддержка", "μ(signal)", "μ(background)"].map((h) => (
                  <th key={h} className="text-left p-2 whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rules.map((rule: any) => (
                <tr key={rule.rule} className="border-t border-border">
                  <td className="p-2 font-mono">{rule.rule}</td>
                  <td className="p-2">{(rule.terms ?? []).join(" · ")}</td>
                  <td className="p-2 text-right font-mono">{Number(rule.support ?? 0).toLocaleString("ru-RU", { maximumFractionDigits: 1 })}</td>
                  <td className="p-2 text-right font-mono">{Number(rule.signal_membership ?? 0).toFixed(4)}</td>
                  <td className="p-2 text-right font-mono">{Number(rule.background_membership ?? 0).toFixed(4)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export default function FuzzyPage() {
  return (
    <ScenarioShell task={TASK} heading={HEADING}>
      <ModernLabDashboard task={TASK} heading={HEADING} afterComparison={<FuzzyOverview />} />
    </ScenarioShell>
  );
}
