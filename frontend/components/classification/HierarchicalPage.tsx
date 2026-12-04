"use client";

import { ScenarioShell } from "@/components/classification/ScenarioShell";
import { useScenarioLab } from "@/components/classification/ScenarioLabContext";
import { ModernLabDashboard } from "@/components/classification/ModernLabDashboard";
import { Card, CardTitle } from "@/components/ui/Card";
import { Bars } from "@/components/classification/charts/LabCharts";

const TASK = "amazon_hierarchical";
const HEADING = "Amazon Reviews 2023 · Hierarchical Classification";

type CountRow = Record<string, string | number | null> & { name: string; count: number };
type TreeChild = { name: string; count?: number; children?: { name: string }[] };
type TreeRoot = { name: string; children?: TreeChild[] };

function HierarchyOverview() {
  const state = useScenarioLab();
  const payload = state?.report as any;
  const hierarchy = payload?.hierarchy;
  if (!hierarchy) {
    return (
      <Card>
        <CardTitle>Иерархия категорий Amazon</CardTitle>
        <p className="text-sm text-slate-500 mt-3">
          Таксономия появится после выполнения ноутбука 07_hierarchical_amazon.ipynb и экспорта lab.json.
        </p>
      </Card>
    );
  }

  const roots: CountRow[] = (hierarchy.root_counts ?? []).map((r: any) => ({ name: String(r.name), count: Number(r.count ?? 0) }));
  const leaves: CountRow[] = (hierarchy.class_counts ?? []).slice(0, 20).map((r: any) => ({ name: String(r.name), count: Number(r.count ?? 0) }));
  const tree: TreeRoot[] = hierarchy.tree ?? [];

  return (
    <div className="space-y-5">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Иерархия товарных категорий · Amazon Reviews 2023</CardTitle>
            <p className="text-xs text-slate-500 mt-2">
              Таксономия датасета (не зависит от выбранной модели). Реальная таксономия из поля categories: корневая категория → подкатегория → конечный путь. В признаки передаётся текст карточки товара, а не целевая категория.
            </p>
          </div>
          <div className="rounded-xl border border-primary-500/20 bg-primary-500/5 px-3 py-2 text-xs text-primary-500">
            {Number(hierarchy.selected_leaf_classes ?? payload?.classes?.length ?? 0).toLocaleString("ru-RU")} конечных классов
          </div>
        </div>
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3 mt-5">
          {tree.map((root) => (
            <div key={root.name} className="rounded-xl border border-border p-3 min-w-0">
              <p className="font-semibold text-sm text-primary-500 break-words">{root.name}</p>
              <div className="space-y-2 mt-3">
                {(root.children ?? []).map((child) => (
                  <div key={`${root.name}-${child.name}`} className="rounded-lg bg-slate-500/[0.045] p-2">
                    <p className="text-xs font-semibold break-words">{child.name}</p>
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {(child.children ?? []).slice(0, 8).map((leaf) => (
                        <span key={leaf.name} className="text-[10px] rounded-md border border-border px-1.5 py-1 text-slate-500 break-words">
                          {leaf.name}
                        </span>
                      ))}
                      {(child.children?.length ?? 0) > 8 && <span className="text-[10px] text-slate-500">+ ещё</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-slate-500 mt-3">
          Глубина исходных путей: до {hierarchy.max_depth ?? "—"} уровней. В эксперименте конечные классы ограничены top-N по частоте только на train.
        </p>
      </Card>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 [&>*]:min-w-0">
        <Bars name="Распределение товаров по корневым категориям" data={roots} keys={["count"]} />
        <Bars name="20 наиболее частых конечных категорий" data={leaves} keys={["count"]} />
      </div>
    </div>
  );
}

export default function HierarchicalPage() {
  return (
    <ScenarioShell task={TASK} heading={HEADING}>
      <ModernLabDashboard task={TASK} heading={HEADING} afterComparison={<HierarchyOverview />} />
    </ScenarioShell>
  );
}
