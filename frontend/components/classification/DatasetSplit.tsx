import type { Report } from "./labTypes";

export type SplitSizes = { train?: number; validation?: number; test?: number };
const entries = [
  { key: "train", name: "Train", color: "#10b981" },
  { key: "validation", name: "Validation", color: "#6366f1" },
  { key: "test", name: "Test", color: "#f59e0b" },
] as const;
const count = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
function sumCounts(values: number[] | undefined): number | undefined {
  return values?.length && values.every(count) ? values.reduce((a,b)=>a+b,0) : undefined;
}
export function reportSplit(report?: Pick<Report, "kind" | "split_sizes" | "split_counts"> | null): SplitSizes {
  const result: SplitSizes = {};
  for (const {key} of entries) {
    const n = report?.split_sizes?.[key];
    // Multi-label supports overlap: their sum is NOT a document count.
    result[key] = count(n) ? n : report?.kind !== "multilabel" ? sumCounts(report?.split_counts?.[key]) : undefined;
  }
  return result;
}
export function modelSplit(counts?: Record<string, number[]>): SplitSizes {
  return {train:sumCounts(counts?.train),validation:sumCounts(counts?.validation ?? counts?.val),test:sumCounts(counts?.test)};
}
export function DatasetSplit({sizes,attribute,value,source}: {sizes:SplitSizes;attribute:string;value:number|string|undefined;source?:string}) {
  const total = entries.reduce((s,{key})=>s+(count(sizes[key])?sizes[key]!:0),0);
  const known = entries.every(({key})=>count(sizes[key])) && total > 0;
  return <div className="space-y-2" title={source}>
    <div className="flex flex-wrap gap-2 text-xs">
      {entries.map(({key,name,color})=><span key={key} className="rounded-lg border border-border px-3 py-1.5"><span className="inline-block h-2 w-2 rounded-full mr-1.5" style={{background:color}}/>{name} <b className="font-mono">{count(sizes[key])?sizes[key]!.toLocaleString("ru-RU"):"—"}</b>{known?` · ${(100*sizes[key]!/total).toFixed(1)}%`:""}</span>)}
      <span className="rounded-lg border border-border px-3 py-1.5">{attribute}: <b>{typeof value==="number"?value.toLocaleString("ru-RU"):value??"—"}</b></span>
    </div>
    {known&&<div className="flex h-1.5 rounded-full overflow-hidden" role="img" aria-label={entries.map(({key,name})=>`${name} ${(100*sizes[key]!/total).toFixed(1)}%`).join(", ")}>{entries.map(({key,color})=><span key={key} style={{width:`${100*sizes[key]!/total}%`,background:color}}/>)}</div>}
  </div>;
}
