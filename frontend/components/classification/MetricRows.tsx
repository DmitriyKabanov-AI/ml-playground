"use client";
import { useEffect, useRef, useState, Children, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

/** Exactly four actual CSS-grid rows at each breakpoint; no clipping or arbitrary tile count. */
export function MetricRows({ children, columns="grid-cols-2 sm:grid-cols-3 lg:grid-cols-5" }: {children:ReactNode;columns?:string}) {
  const ref=useRef<HTMLDivElement>(null);
  const [cols,setCols]=useState(2);
  const [expanded,setExpanded]=useState(false);
  const items=Children.toArray(children);
  useEffect(()=>{
    const el=ref.current;
    if(!el)return;
    const measure=()=>{const value=getComputedStyle(el).gridTemplateColumns; const n=value.trim().split(/\s+/).filter(Boolean).length; if(n>0&&value!=="none")setCols(n);};
    measure(); const observer=new ResizeObserver(measure);observer.observe(el);window.addEventListener("resize",measure);
    return()=>{observer.disconnect();window.removeEventListener("resize",measure);};
  },[]);
  const limit=cols*4;const extra=Math.max(0,items.length-limit);
  return <div className="space-y-3"><div ref={ref} className={`grid ${columns} gap-3`}>{expanded?items:items.slice(0,limit)}</div>
    {extra>0&&<button type="button" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)} className="w-full flex items-center justify-center gap-2 rounded-xl border border-border py-3 text-xs font-semibold text-primary-500 hover:bg-primary-500/5 transition-colors">
      {expanded?"Свернуть метрики":`Показать ещё ${extra} метрик · всего ${items.length}`}{expanded?<ChevronUp size={16}/>:<ChevronDown size={16}/>}
    </button>}</div>;
}
