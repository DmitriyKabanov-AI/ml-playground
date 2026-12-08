import type { Report } from "@/components/classification/labTypes";
import type { FlightsReport } from "@/lib/data/reports";

type Obj = Record<string, unknown>;
const record = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const fail = (): never => { throw new Error("Несовместимый lab.json Flight Delays. Выполните обновлённый notebook 02 до конца."); };

// A view of the same models array, not a second file or independent experiment.
export function flightReportFromLab(lab: Report): FlightsReport {
  const raw = lab as unknown as Obj;
  const flights = raw.flights;
  if (!record(flights)) return fail();
  const meta = flights.meta, headline = flights.headline, manifest = raw.event_explorer;
  if (!record(meta) || !record(headline) || !record(manifest)) return fail();
  const id = raw.experiment_id;
  if (typeof id !== "string" || meta.experiment_id !== id || meta.task !== "flight_delays" ||
      meta.generated_at !== lab.generated_at || headline.best_model !== lab.best_model ||
      meta.n_test !== lab.split_sizes?.test || meta.n_train !== lab.split_sizes?.train ||
      meta.n_val !== lab.split_sizes?.validation || manifest.count !== meta.n_test ||
      manifest.task !== "flight_delays" || manifest.split !== "test" || manifest.directory !== `explorer_${id}` ||
      !Array.isArray(manifest.models) || manifest.models.length !== lab.models.length || !record(flights.eda)) return fail();
  const names = new Set(lab.models.map(m => m.name));
  if (names.size !== lab.models.length || !lab.best_model || !names.has(lab.best_model) ||
      new Set(manifest.models.map(m => record(m) ? m.name : null)).size !== names.size) return fail();
  for (const model of lab.models) {
    const m = model as unknown as Obj;
    const cm = model.test.confusion_matrix;
    const c = m.confusion_counts;
    if (!record(c) || m.experiment_id !== id || !Array.isArray(cm) || cm.length !== 2 ||
        cm.some(r => !Array.isArray(r) || r.length !== 2 || r.some(n => !Number.isSafeInteger(n) || n < 0)) ||
        c.tn !== cm[0][0] || c.fp !== cm[0][1] || c.fn !== cm[1][0] || c.tp !== cm[1][1] ||
        cm[0][0] + cm[0][1] !== lab.split_counts.test?.[0] || cm[1][0] + cm[1][1] !== lab.split_counts.test?.[1] ||
        m.threshold !== model.test.threshold || m.ap !== model.test.metrics.average_precision ||
        m.brier !== model.test.metrics.brier_score || !record(m.sweep) || !record(m.curves) ||
        !manifest.models.some(em => record(em) && em.name === model.name && em.threshold === m.threshold)) return fail();
  }
  return { ...flights, models: lab.models, event_explorer: manifest } as unknown as FlightsReport;
}
