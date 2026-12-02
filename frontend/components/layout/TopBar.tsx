"use client";
import { ThemeToggle } from "./ThemeToggle";
import { Download, Search } from "lucide-react";
import { useState } from "react";
import { usePathname } from "next/navigation";

const classificationRoutes = new Set(["/classification", "/flight-delays", "/network-intrusion", "/iris", "/accident-severity", "/arxiv", "/yelp-reviews", "/hierarchical", "/fuzzy"]);
const downloadClass = "flex items-center gap-2 text-sm px-3 py-2 rounded-xl glass transition-shadow hover:shadow-[0_0_24px_rgba(99,102,241,0.3)]";

export function TopBar() {
  const pathname = usePathname();
  const classification = classificationRoutes.has((pathname ?? "").replace(/\/$/, ""));
  const [exporting, setExporting] = useState(false);
  async function exportReport() {
    if (exporting) return;
    const path = window.location.pathname, search = window.location.search;
    setExporting(true);
    try {
      const { classificationTask, downloadTaskReport } = await import("@/lib/reportExport");
      const task = classificationTask(path, search);
      if (!task) throw new Error("Выберите задачу классификации.");
      await downloadTaskReport(task);
    } catch (error) {
      window.alert(`Не удалось скачать Report.json: ${error instanceof Error ? error.message : String(error)}`);
    } finally { setExporting(false); }
  }
  return (
    <header className="flex items-center justify-between px-6 lg:px-10 py-4">
      <div className="hidden sm:flex items-center gap-2 glass rounded-xl px-3 py-2 w-80">
        <Search size={16} className="text-slate-400" />
        <input
          placeholder="Поиск по моделям, метрикам..."
          className="bg-transparent outline-none text-sm w-full placeholder:text-slate-500"
        />
      </div>
      <div className="flex items-center gap-3 ml-auto">
        {classification ? (
          <button type="button" onClick={exportReport} disabled={exporting}
            aria-busy={exporting} className={`${downloadClass} disabled:opacity-50 disabled:cursor-wait`}>
            <Download size={16} /> {exporting ? "Подготовка…" : "Скачать Report.json"}
          </button>
        ) : (
          <a href="/artifacts/index.json" download className={downloadClass}>
            <Download size={16} /> index.json
          </a>
        )}
        <ThemeToggle />
      </div>
    </header>
  );
}