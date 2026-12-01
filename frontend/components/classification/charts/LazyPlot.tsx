"use client";
import { useId, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

/** No chart component is mounted and no render callback is evaluated while closed. */
export function LazyPlot({render, label="график"}: {render:()=>ReactNode; label?:string}) {
  const [open,setOpen]=useState(false);
  const id=useId();
  return <div className="mt-3 space-y-3 min-w-0">
    <button type="button" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(v=>!v)} className="flex w-full items-center justify-center gap-2 rounded-xl border border-border py-2.5 text-xs font-medium text-primary-500 hover:bg-primary-500/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500">
      {open?`Скрыть ${label}`:`Показать ${label}`}{open?<ChevronUp size={15}/>:<ChevronDown size={15}/>}
    </button>
    <div id={id} hidden={!open}>{open?render():null}</div>
  </div>;
}
