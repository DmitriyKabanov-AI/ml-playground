"use client";
import { useEffect, useState } from "react";
import {
  Sprout,
  PlaneTakeoff,
  ShieldAlert,
  TrafficCone,
  BookOpen,
  Star,
  GitBranch,
  BrainCircuit,
} from "lucide-react";
import { ScenarioShell } from "@/components/classification/ScenarioShell";
import { cn } from "@/lib/utils";

import IrisPage from "@/app/iris/page";
import FlightDelaysPage from "@/app/flight-delays/page";
import NetworkIntrusionPage from "@/app/network-intrusion/page";
import AccidentSeverityPage from "@/app/accident-severity/page";
import HierarchicalPage from "@/components/classification/HierarchicalPage";
import FuzzyPage from "@/components/classification/FuzzyPage";

const TABS = [
  // Бинарная классификация
  { id: "flights", label: "Flight Delays · 5.8 млн", sub: "Бинарная · прогноз задержки рейса", icon: PlaneTakeoff },
  { id: "intrusion", label: "Network Intrusion · 2.8 млн", sub: "Бинарная · редкие атаки, сильный дисбаланс", icon: ShieldAlert },

  // Многоклассовая классификация
  { id: "iris", label: "Iris · 150 шт", sub: "Многоклассовая · 3 вида ирисов", icon: Sprout },
  { id: "accidents", label: "US Accidents · 7.7 млн", sub: "Многоклассовая · дисбаланс классов", icon: TrafficCone },

  // Многометочная, порядковая и иерархическая классификация
  { id: "arxiv", label: "arXiv · миллионы статей", sub: "Многометочная · несколько тегов на статью", icon: BookOpen },
  { id: "yelp", label: "Yelp Reviews · 6.99 млн", sub: "Порядковая · рейтинг 1–5 звёзд", icon: Star },
  { id: "hierarchical", label: "Amazon Taxonomy · ~1.6 млн", sub: "Иерархическая · дерево категорий", icon: GitBranch },

  // Дополнительный тип
  { id: "fuzzy", label: "HIGGS · 11 млн", sub: "Нечёткая · степень принадлежности", icon: BrainCircuit },
] as const;

type TabId = typeof TABS[number]["id"];
const ALLOWED: TabId[] = TABS.map((t) => t.id);

// Старые закладки (?tab=bc-fp и т.п.) ведут на ближайшую по смыслу новую вкладку.
const LEGACY: Record<string, TabId> = {
  "bc-fp": "flights",
  "flight-delay": "flights",
  "taxi-payment": "intrusion",
  "cover-type": "accidents",
  "bc-fn": "flights",
  fraud: "intrusion",
  digits: "accidents",
};

export function ClassificationTabs() {
  // При static export URL доступен только на клиенте. Не монтируем
  // Flight Delays по умолчанию до определения вкладки из URL.
  const [active, setActive] = useState<TabId | null>(null);

  // Синхронизация с URL: ?tab=iris|flights|intrusion|accidents
  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get("tab");
    const p = raw && (ALLOWED as string[]).includes(raw)
      ? (raw as TabId)
      : raw && Object.prototype.hasOwnProperty.call(LEGACY, raw)
        ? LEGACY[raw]
        : "flights";
    setActive(p);
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-black">Классификация</h1>
        <p className="text-slate-500 mt-2">
          Восемь задач из{" "}
          <code className="px-1.5 py-0.5 rounded bg-slate-500/10">
            artifacts/classification/
          </code>
          {" "}· семь Spark-сценариев · расширенные метрики, модели и графики
        </p>
      </div>

      <section
        aria-label="Раздел классификации"
        className="grid w-full grid-cols-2 gap-2 sm:grid-cols-4"
      >
        {TABS.map((t) => {
          const Icon = t.icon;
          const isActive = active === t.id;

          return (
            <button
              key={t.id}
              type="button"
              aria-current={isActive ? "page" : undefined}
              onClick={() => {
                setActive(t.id);
                if (typeof window !== "undefined") {
                  const url = new URL(window.location.href);
                  url.searchParams.set("tab", t.id);
                  window.history.replaceState(null, "", url.toString());
                }
              }}
              className={cn(
                "classification-tab flex min-w-0 w-full items-center gap-2 rounded-xl border px-2.5 py-2.5 text-left transition-all",
                isActive
                  ? "border-primary-500/30 bg-gradient-to-br from-primary-500/15 to-violet-500/10 shadow-[inset_0_0_0_1px_rgba(99,102,241,0.35)]"
                  : "border-border bg-slate-500/[0.025] hover:bg-slate-500/[0.07]"
              )}
            >
              <span className="classification-tab__effect" aria-hidden="true">
                {[1, 2, 3, 4, 5].map((circle) => (
                  <span key={circle} className="classification-tab__circle" />
                ))}
              </span>
              <Icon
                size={16}
                className={cn(
                  "classification-tab__icon shrink-0",
                  isActive ? "text-primary-500" : "text-slate-500"
                )}
              />
              <span className="classification-tab__content flex min-w-0 flex-1 flex-col">
                <span
                  className={cn(
                    "text-[10px] font-semibold leading-tight",
                    isActive ? "text-slate-900 dark:text-white" : "text-slate-600 dark:text-slate-300"
                  )}
                >
                  {t.label}
                </span>
                <span className="mt-1 text-[9px] leading-snug text-slate-500">
                  {t.sub}
                </span>
              </span>
            </button>
          );
        })}
      </section>

      <div key={active}>
        {active === "iris" && <IrisPage />}
        {active === "flights" && <FlightDelaysPage />}
        {active === "intrusion" && <NetworkIntrusionPage />}
        {active === "accidents" && <AccidentSeverityPage />}
        {active === "arxiv" && <ScenarioShell task="arxiv_multilabel" heading="arXiv · multilabel" />}
        {active === "yelp" && <ScenarioShell task="yelp_reviews" heading="Yelp Reviews · ordinal" />}
        {active === "hierarchical" && <HierarchicalPage />}
        {active === "fuzzy" && <FuzzyPage />}
      </div>
    </div>
  );
}
