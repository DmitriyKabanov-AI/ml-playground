"use client";
import { useEffect, useState } from "react";
import { Sprout, PlaneTakeoff, ShieldAlert, TrafficCone, BookOpen, Star, GitBranch, BrainCircuit } from "lucide-react";
import { ScenarioShell } from "@/components/classification/ScenarioShell";
import { cn } from "@/lib/utils";

import IrisPage from "@/app/iris/page";
import FlightDelaysPage from "@/app/flight-delays/page";
import NetworkIntrusionPage from "@/app/network-intrusion/page";
import AccidentSeverityPage from "@/app/accident-severity/page";
import HierarchicalPage from "@/components/classification/HierarchicalPage";
import FuzzyPage from "@/components/classification/FuzzyPage";

const TABS = [
  { id: "flights", label: "Flight Delays · 5.8 млн", sub: "Бинарная классификация", icon: PlaneTakeoff, accent: "border-t-sky-400", iconTone: "text-sky-400" },
  { id: "iris", label: "Iris · 150 шт", sub: "Многоклассовая классификация", icon: Sprout, accent: "border-t-emerald-400", iconTone: "text-emerald-400" },
  { id: "intrusion", label: "Network Intrusion · 2.8 млн", sub: "Редкие атаки · экстремальный дисбаланс", icon: ShieldAlert, accent: "border-t-rose-400", iconTone: "text-rose-400" },
  { id: "accidents", label: "US Accidents · 7.7 млн", sub: "Многоклассовый дисбаланс · macro vs weighted", icon: TrafficCone, accent: "border-t-amber-400", iconTone: "text-amber-400" },
  { id: "arxiv", label: "arXiv · миллионы статей", sub: "Многометочная классификация · Spark NLP", icon: BookOpen, accent: "border-t-violet-400", iconTone: "text-violet-400" },
  { id: "yelp", label: "Yelp Reviews · 6.99 млн", sub: "Порядковая классификация · Spark NLP", icon: Star, accent: "border-t-orange-400", iconTone: "text-orange-400" },
  { id: "hierarchical", label: "Amazon Taxonomy · ~1.6 млн", sub: "Иерархическая классификация · Spark ML", icon: GitBranch, accent: "border-t-fuchsia-400", iconTone: "text-fuchsia-400" },
  { id: "fuzzy", label: "HIGGS · 11 млн", sub: "Нечёткая классификация · степени принадлежности · Spark ML", icon: BrainCircuit, accent: "border-t-cyan-400", iconTone: "text-cyan-400" },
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
  const [active, setActive] = useState<TabId>("flights");
  // Синхронизация с URL: ?tab=iris|flights|intrusion|accidents
  useEffect(() => {
    if (typeof window === "undefined") return;
    const raw = new URLSearchParams(window.location.search).get("tab");
    if (!raw) return;
    const p = (ALLOWED as string[]).includes(raw) ? (raw as TabId) : LEGACY[raw];
    if (p) setActive(p);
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
        className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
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
                "group flex min-h-[96px] w-full items-start rounded-xl border border-border border-t-[3px] px-4 py-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500",
                t.accent,
                isActive
                  ? "border-primary-500/40 bg-gradient-to-br from-primary-500/15 to-violet-500/10 shadow-[inset_0_0_0_1px_rgba(99,102,241,0.28)]"
                  : "bg-slate-500/[0.035] hover:-translate-y-0.5 hover:bg-slate-500/[0.08] hover:shadow-glass"
              )}
            >
              <span className="flex w-full min-w-0 items-start gap-3">
                <span
                  className={cn(
                    "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-500/10",
                    isActive ? "bg-primary-500/15 text-primary-400" : t.iconTone
                  )}
                >
                  <Icon size={16} />
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      "block whitespace-normal text-sm font-semibold leading-snug",
                      isActive
                        ? "text-slate-900 dark:text-white"
                        : "text-slate-800 dark:text-slate-200"
                    )}
                  >
                    {t.label}
                  </span>
                  <span className="mt-1.5 block whitespace-normal text-xs leading-relaxed text-slate-500">
                    {t.sub}
                  </span>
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