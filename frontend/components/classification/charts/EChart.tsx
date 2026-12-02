"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Download } from "lucide-react";
import type { EChartsOption } from "echarts";
import type { EChartsType } from "echarts/core";
import { useAppStore } from "@/lib/store";

// A type-only import above does not load the chart engine. The shared promise
// starts when a chart approaches the viewport; it is reused by all charts.
let engine: Promise<typeof import("./engine")> | undefined;
function loadEngine(){return engine??=(import("./engine").catch(error=>{engine=undefined;throw error;}));}
export function EChart({option,height=300,label="График",className=""}:{option:EChartsOption;height?:number;label?:string;className?:string}) {
  const root=useRef<HTMLDivElement>(null);
  const chart=useRef<EChartsType|null>(null);
  const [titleSlot,setTitleSlot]=useState<HTMLElement|null>(null);
  // The slot belongs to the nearest preceding chart title inside this card.
  // Explicit subheadings keep separate downloads for multi-chart cards.
  useEffect(()=>{
    const element=root.current;
    if(!element)return;
    const card=element.closest(".glass");
    const slots=card?.querySelectorAll<HTMLElement>("[data-chart-download-slot]");
    let target:HTMLElement|null=null;
    slots?.forEach(slot=>{
      if(slot.closest(".glass")===card && (slot.compareDocumentPosition(element)&Node.DOCUMENT_POSITION_FOLLOWING))target=slot;
    });
    setTitleSlot(target);
  },[]);
  const latest=useRef(option);latest.current=option;
  const theme=useAppStore(s=>s.theme);
  const [error,setError]=useState("");const [ready,setReady]=useState(false);const [retry,setRetry]=useState(0);
  useEffect(()=>{
    let alive=true; let observer:ResizeObserver|undefined;
    setError("");setReady(false);
    loadEngine().then(echarts=>{
      if(!alive||!root.current)return;
      const instance=echarts.init(root.current,theme==="dark"?"dark":undefined,{renderer:"canvas"});chart.current=instance;
      instance.setOption({backgroundColor:"transparent",...latest.current},{notMerge:true});
      observer=new ResizeObserver(()=>{if(!instance.isDisposed())instance.resize();});observer.observe(root.current);
      setReady(true);
    }).catch(e=>{if(alive)setError(String(e));});
    return()=>{alive=false;observer?.disconnect();chart.current?.dispose();chart.current=null;};
  },[theme,retry]);
  useEffect(()=>{try{chart.current?.setOption({backgroundColor:"transparent",...option},{notMerge:true});}catch(e){setReady(false);setError(String(e));}},[option]);
  const savePNG=()=>{
    const instance=chart.current;
    if(!ready||!instance||instance.isDisposed())return;
    const url=instance.getDataURL({type:"png",pixelRatio:2,excludeComponents:["toolbox"]});
    if(!url)return;
    const link=document.createElement("a");
    link.href=url;
    link.download="echarts.png";
    document.body.appendChild(link);
    link.click();
    link.remove();
  };
  const downloadButton=<button type="button" title="Сохранить PNG" aria-label="Сохранить PNG" disabled={!ready}
    onClick={savePNG} className="ml-1.5 inline-flex align-middle items-center justify-center rounded p-0.5 text-current hover:text-primary-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500 disabled:opacity-40 disabled:cursor-not-allowed">
    <Download size={14} aria-hidden="true"/>
  </button>;
  return <div className={`relative min-w-0 ${className}`}>
    {titleSlot?createPortal(downloadButton,titleSlot):<div className="absolute right-2 top-0 z-10">{downloadButton}</div>}
    <div ref={root} style={{width:"100%",height}} role="img" aria-label={label}/>
    {!ready&&<div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-xs text-slate-500" role="status">{error?<><span className="text-rose-500">Не удалось загрузить ECharts: {error}</span><button className="rounded-lg border border-border px-3 py-2" onClick={()=>setRetry(x=>x+1)}>Повторить</button></>:"Загрузка графика…"}</div>}
  </div>;
}
