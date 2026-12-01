"use client";
import { createContext, useContext, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
const GraphContext = createContext<boolean | null>(null);
export const useGraphsOpen = () => useContext(GraphContext);
/** One control per scenario, default expanded. Collapsing unmounts chart content. */
export function GraphScope({children}:{children:ReactNode}) {
  const [open,setOpen]=useState(true);
  return <GraphContext.Provider value={open}>
    <div className="space-y-5">
      <div className="sticky top-0 z-30 flex justify-end pointer-events-none"><button type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)} className="pointer-events-auto flex items-center gap-2 rounded-xl border border-border bg-bg shadow-sm px-4 py-2 text-sm font-medium text-primary-500 hover:border-primary-500/50">{open?"Свернуть все графики":"Развернуть все графики"}{open?<ChevronUp size={16}/>:<ChevronDown size={16}/>}</button></div>
      {children}
    </div>
  </GraphContext.Provider>;
}
