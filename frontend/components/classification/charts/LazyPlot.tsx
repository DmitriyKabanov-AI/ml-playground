"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useGraphsOpen } from "./GraphScope";

/** Expanded layout immediately; options and engine are created near the viewport. */
function DeferredPlot({render,height}:{render:()=>ReactNode;height:number}) {
  const ref=useRef<HTMLDivElement>(null);
  const [visible,setVisible]=useState(false);
  useEffect(()=>{
    const el=ref.current;
    if(!el||visible)return;
    // The main element is scrollable: root=null observes its clipping ancestors too.
    if(typeof IntersectionObserver==="undefined"){setVisible(true);return;}
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting)){setVisible(true);observer.disconnect();}
    },{root:null,rootMargin:"350px 0px",threshold:0});
    observer.observe(el);return()=>observer.disconnect();
  },[visible]);
  return <div ref={ref} className="min-w-0">{visible?render():<div className="flex items-center justify-center rounded-lg bg-slate-500/[0.025] text-xs text-slate-500" style={{height}} aria-label="График будет построен при прокрутке">График загрузится при приближении к экрану</div>}</div>;
}
export function LazyPlot({render,label="график",height=300}:{render:()=>ReactNode;label?:string;height?:number}) {
  const all=useGraphsOpen();
  const [local,setLocal]=useState(true);
  const open=all??local;
  if(all!==null)return open?<div className="mt-3 min-w-0"><DeferredPlot render={render} height={height}/></div>:null;
  return <div className="mt-3 space-y-3 min-w-0"><button type="button" aria-expanded={open} onClick={()=>setLocal(v=>!v)} className="flex w-full items-center justify-center gap-2 rounded-xl border border-border py-2.5 text-xs font-medium text-primary-500">{open?`Скрыть ${label}`:`Показать ${label}`}{open?<ChevronUp size={15}/>:<ChevronDown size={15}/>}</button>{open&&<DeferredPlot render={render} height={height}/>}</div>;
}
