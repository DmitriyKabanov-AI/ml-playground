"use client";
import { useState, useId, Suspense, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Card } from "@/components/ui/Card";

/** Children are created only after opening; closing unmounts chart instances. */
export function Disclosure({ title, description, render, initiallyOpen=false }: {title:string;description?:string;render:()=>ReactNode;initiallyOpen?:boolean}) {
  const [open,setOpen]=useState(initiallyOpen);
  const id=useId();
  return <section className="space-y-4">
    <Card className="!p-0 overflow-hidden">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(v=>!v)} className="flex w-full items-center justify-between gap-4 p-5 text-left hover:bg-slate-500/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500">
        <span className="min-w-0"><span className="block text-sm font-bold">{title}</span>{description&&<span className="block text-xs text-slate-500 mt-1">{description}</span>}</span>
        <span className="flex items-center gap-2 shrink-0 text-xs text-slate-500"><span className="hidden sm:inline">{open?"Свернуть":"Открыть"}</span>{open?<ChevronUp size={18}/>:<ChevronDown size={18}/>}</span>
      </button>
    </Card>
    <div id={id} hidden={!open}>{open&&<div className="space-y-5"><Suspense fallback={<p role="status" className="text-xs text-slate-500 p-4">Загрузка раздела…</p>}>{render()}</Suspense></div>}</div>
  </section>;
}
