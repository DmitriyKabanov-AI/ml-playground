"use client";
import {useEffect,useMemo,useState} from "react";
import type {EChartsOption} from "echarts";
import {EChart} from "../classification/charts/EChart";
import {axis,base} from "../classification/charts/options";
import {LazyPlot} from "../classification/charts/LazyPlot";
import {parseManifest,useEvents,useScores,scoreAt,type Events,type Manifest,type ExplorerModel,type Score} from "../classification/explorers/EventExplorerData";

// A single pass over test; only ten extremal records per threshold bucket are
// retained. No full-data sort, no per-hover scan, no synthetic flight records.
type Ranked = {id:number;score:number;label:0|1};
type Point = {threshold:number;recall:number;precision:number;tp:number;fp:number;top:Ranked[];near:Ranked[]};
const desc=(a:Ranked,b:Ranked)=>b.score-a.score||a.id-b.id;
const asc=(a:Ranked,b:Ranked)=>a.score-b.score||a.id-b.id;
function keep(list:Ranked[],id:number,score:number,label:0|1,compare:(a:Ranked,b:Ranked)=>number){
  const item:Ranked={id,score,label};
  if(list.length===10&&compare(item,list[9])>=0)return;
  let j=list.length;while(j>0&&compare(item,list[j-1])<0)j--;
  list.splice(j,0,item);if(list.length>10)list.pop();
}
export function createPRScan(data:Events,scores:Score){
  const {manifest:m,rows}=data,b=m.bins,w=m.columns.length,y=m.columns.indexOf("label");
  if(y<0||rows.length!==m.count*w||typeof scores!=="number"&&scores.length!==m.count)throw Error("Несовместимые данные рейсов и модели");
  const neg=new Uint32Array(b+1),pos=new Uint32Array(b+1),top:Ranked[]=[],near=Array.from({length:b+1},()=>[] as Ranked[]);
  let done=0,positives=0;
  return {
    scan(limit:number){
      const end=Math.min(m.count,done+limit);
      for(;done<end;done++){
        const s=scoreAt(scores,done),label=rows[done*w+y];
        if(!Number.isFinite(s)||s<0||s>1||(label!==0&&label!==1))throw Error("Некорректная вероятность или фактический класс");
        let k=Math.min(b,Math.floor(s*b));
        // Compare the actual float64 score with the represented threshold,
        // including numbers immediately on either side of a grid boundary.
        if(k>0&&s<k/b)k--;
        if(k<b&&s>=(k+1)/b)k++;
        if(label===1){pos[k]++;positives++;}else neg[k]++;
        keep(top,done,s,label,desc);keep(near[k],done,s,label,asc);
      }
      return done;
    },
    finish():Point[]{
      if(done!==m.count)throw Error("Неполный проход test");
      if(!positives)return [];
      let tp=0,fp=0,nearest:Ranked[]=[];const points:Point[]=[];
      for(let k=b;k>=0;k--){
        tp+=pos[k];fp+=neg[k];
        if(!(tp+fp))continue; // precision is undefined when no flight is selected
        const threshold=k/b;
        nearest=[...nearest,...near[k]].sort(asc).slice(0,10);
        points.push({threshold,recall:tp/positives,precision:tp/(tp+fp),tp,fp,
          top:top.filter(r=>r.score>=threshold),near:[...nearest]});
      }
      return points;
    }
  };
}
const escapeHTML=(v:unknown)=>String(v??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
const num=(n:number)=>n.toLocaleString("ru-RU");
const percent=(n:number)=>(n*100).toFixed(2)+"%";
const rankModes=[["top","Топ-10 по убыванию score"],["near","Топ-10 по возрастанию score"]] as const;
const pad=(n:number)=>String(n).padStart(2,"0");
function flightLabel(data:Events,id:number){
  const {rows,manifest:m}=data,w=m.columns.length,o=id*w;
  const code=(i:number)=>m.airports?.[i]?.code??"—";
  const date=rows[o],minute=Math.floor(rows[o+1]);
  return {route:`${code(rows[o+7])} → ${code(rows[o+8])}`,detail:`#${id+1} · ${m.airlines?.[rows[o+9]]?.code??"—"} · ${pad(date%100)}.${pad(Math.floor(date/100))} ${pad(Math.floor(minute/60))}:${pad(minute%60)}`};
}
export function tooltipHTML(p:Point,data:Events,mode:"top"|"near",name:string){
  const records=p[mode],errors=records.filter(r=>r.label===0).length;
  return `<div style="font:11px/1.45 Inter,system-ui,sans-serif;white-space:normal;max-width:320px;color:#e2e8f0;box-sizing:border-box">
    <div style="font-size:10px;color:#94a3b8;overflow-wrap:anywhere">${escapeHTML(name)} · test</div>
    <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;margin:6px 0;font-variant-numeric:tabular-nums">
      ${[["Порог ≥",p.threshold.toFixed(3)],["Recall",percent(p.recall)],["Precision",percent(p.precision)]].map(([label,value])=>`<div style="padding:5px 4px;border:1px solid #334155;border-radius:6px;text-align:center"><div style="font-size:9px;color:#94a3b8">${label}</div><b style="font-size:12px">${value}</b></div>`).join("")}
    </div>
    <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 8px;padding:3px 0"> <span>Отобрано: <b>${num(p.tp+p.fp)}</b></span><span>FP: <b style="color:#fda4af">${num(p.fp)} (${percent(1-p.precision)})</b></span></div>
    <div style="margin:6px 0 2px;font-size:10px;color:#cbd5e1">${rankModes[mode==="top"?0:1][1]}</div>
    <div style="margin-bottom:5px;font-weight:600;color:${errors?"#fda4af":"#6ee7b7"}">ошибок: ${errors} из ${records.length}</div>
    <table style="width:100%;border-collapse:separate;border-spacing:0 2px;font:10px/1.35 Inter,system-ui,sans-serif;text-align:left;white-space:normal">
    <thead style="color:#94a3b8"><tr><th style="padding:3px">Рейс</th><th style="padding:3px">Score</th><th style="padding:3px">Ожидали</th><th style="padding:3px">Факт</th></tr></thead><tbody>
    ${records.map(r=>{const f=flightLabel(data,r.id),good=r.label===1;return `<tr style="background:${good?"rgba(16,185,129,.15)":"rgba(244,63,94,.18)"};color:${good?"#a7f3d0":"#fecdd3"}"><td style="padding:4px;overflow-wrap:anywhere"><b>${escapeHTML(f.route)}</b><div style="font-size:9px;color:#cbd5e1">${escapeHTML(f.detail)}</div></td><td style="padding:4px;font-variant-numeric:tabular-nums" title="${escapeHTML(r.score)}">${r.score.toFixed(6)}</td><td style="padding:4px">задержка</td><td style="padding:4px">${good?"задержка":"вовремя"}</td></tr>`}).join("")}
    </tbody></table><div style="font-size:9px;color:#94a3b8;margin-top:3px"># — порядковый ID test, не номер рейса перевозчика.</div></div>`;
}
export function pointAtRecall(params:unknown,points:Point[]|null):Point|undefined{
  if(!points?.length)return undefined;
  const item=(Array.isArray(params)?params[0]:params) as {dataIndex?:number}|null|undefined;
  const index=item?.dataIndex;
  if(typeof index!=="number"||!Number.isInteger(index)||index<0||index>=points.length)return undefined;
  let end=index;
  while(end+1<points.length&&points[end+1].recall===points[index].recall)end++;
  return points[end];
}
function PRChart({data,scores,model}:{data:Events;scores:Score;model:ExplorerModel}){
  const [mode,setMode]=useState<"top"|"near">("top");
  const [points,setPoints]=useState<Point[]|null>(null),[progress,setProgress]=useState(0),[error,setError]=useState("");
  useEffect(()=>{
    let cancelled=false,timer:ReturnType<typeof setTimeout>|undefined;
    setPoints(null);setProgress(0);setError("");
    try{
      const scan=createPRScan(data,scores);
      const run=()=>{if(cancelled)return;try{const n=scan.scan(32768);setProgress(n/data.manifest.count);if(n===data.manifest.count)setPoints(scan.finish());else timer=setTimeout(run,0);}catch(e){setError(String(e));}};
      timer=setTimeout(run,0);
    }catch(e){setError(String(e));}
    return()=>{cancelled=true;if(timer!==undefined)clearTimeout(timer);};
  },[data,scores]);
  const option=useMemo<EChartsOption>(()=>({
    ...base,grid:{left:12,right:18,top:25,bottom:40,containLabel:true},
    legend:{show:false},
    xAxis:{...axis,type:"value",min:0,max:1,name:"Recall",nameLocation:"middle",nameGap:28,axisPointer:{show:true,snap:true,label:{show:false}}},
    yAxis:{...axis,type:"value",min:0,max:1,name:"Precision",nameGap:12,axisPointer:{show:false}},
    tooltip:{trigger:"axis",triggerOn:"mousemove|click",axisPointer:{axis:"x",type:"line",snap:true,label:{show:false},lineStyle:{color:"#818cf8",type:"dashed",width:1}},renderMode:"html",confine:true,backgroundColor:"#101827",borderColor:"#475569",borderWidth:1,padding:8,textStyle:{color:"#e2e8f0",fontSize:11},transitionDuration:0,enterable:false,hideDelay:0,
      // Axis-triggered tooltip: use the nearest saved Recall across the full plot,
      // not hit-testing individual symbols. Place the table opposite the cursor when space permits.
      position:(point,_params,_dom,_rect,size)=>[Math.max(0,Math.min(size.viewSize[0]-size.contentSize[0],point[0]<size.viewSize[0]/2?size.viewSize[0]-size.contentSize[0]-4:4)),Math.max(0,Math.min(size.viewSize[1]-size.contentSize[1],point[1]-size.contentSize[1]/2))],
      formatter:(params)=>{const p=pointAtRecall(params,points);return p?tooltipHTML(p,data,mode,model.name):"";}},
    series:[{type:"line",name:model.name,showSymbol:true,symbol:"circle",symbolSize:5,lineStyle:{color:"#6366f1",width:2.5},itemStyle:{color:"#818cf8"},emphasis:{scale:true},data:points?.map(p=>[p.recall,p.precision,p.threshold])??[],encode:{x:0,y:1,tooltip:[2]}}]
  }),[points,data,mode,model.name]);
  return <div className="w-full min-w-0 space-y-3">
    <div className="grid grid-cols-2 gap-2 w-full min-w-0" role="group" aria-label="Сортировка рейсов в подсказке">{rankModes.map(([v,label])=><button type="button" key={v} aria-pressed={mode===v} onClick={()=>setMode(v)} className={`w-full min-w-0 whitespace-normal break-words rounded-lg border px-2 py-2 text-[11px] leading-snug font-medium text-center transition-colors ${mode===v?"bg-indigo-500 text-white border-indigo-500":"border-border hover:border-indigo-500/50"}`}>{label}</button>)}</div>
    {error?<div className="rounded-xl border border-rose-500/30 p-4 text-xs text-rose-500">Не удалось построить PR: {error}</div>:!points?<div className="h-[520px] rounded-xl bg-slate-500/5 flex flex-col gap-3 justify-center items-center text-xs text-slate-500" role="status">Обработка test · {Math.round(progress*100)}%<div className="w-1/2 h-1 rounded-full bg-slate-500/10 overflow-hidden"><div className="h-full bg-indigo-500" style={{width:`${progress*100}%`}}/></div></div>:points.length?<EChart option={option} height={520} className="w-full" label="PR-кривая выбранной модели с реальными рейсами"/>:<p className="text-xs text-slate-500 p-4">В test нет положительных меток. Recall не определён.</p>}
    <div className="space-y-1.5 text-[11px] leading-relaxed text-slate-500 break-words">
      <p>{mode==="top"?"Десять наибольших score ≥ порога. При снижении порога состав уже заполненной десятки не меняется.":"Десять наименьших score ≥ порога, от меньшего к большему. Это пограничные рейсы, а не случайная выборка."}</p>
      <p>FP / (TP + FP) — доля ошибок среди всех отобранных рейсов. Пустые пороги исключены; при одинаковом Recall показан минимальный порог.</p>
    </div>
  </div>;
}
function Loader({manifest,model}:{manifest:Manifest;model:ExplorerModel}){
  const events=useEvents(manifest,true),scores=useScores(manifest,model,true),error=events.error||scores.error;
  if(error)return <div className="rounded-xl border border-border p-4 text-xs space-y-3"><p className="text-rose-500">Не удалось загрузить индивидуальный test: {error}</p><button className="rounded-lg border border-border px-3 py-2" type="button" onClick={()=>{events.retry();scores.retry();}}>Повторить</button></div>;
  if(!events.data||scores.scores===null)return <div className="h-[520px] rounded-xl bg-slate-500/5 flex items-center justify-center p-4 text-center text-xs text-slate-500" role="status">Загрузка рейсов и прогнозов выбранной модели…</div>;
  return <PRChart data={events.data} scores={scores.scores} model={model}/>;
}
export default function FlightPRExplorer({raw,expected,modelName}:{raw:unknown;expected:number;modelName:string}){
  const {manifest,error}=useMemo(()=>parseManifest(raw,"flight_delays",expected),[raw,expected]);
  const model=manifest?.models.find(m=>m.name===modelName);
  return <div className="w-full min-w-0">
    <p className="text-xs text-slate-500 mb-1 leading-snug">Precision–Recall · реальные рейсы<span data-chart-download-slot=""/></p>
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 leading-snug">
      <span className="min-w-0 break-words font-medium">{modelName}</span><span className="shrink-0 rounded border border-border px-1.5 py-0.5">Весь test</span>
    </div>
    <p className="mt-1 text-[11px] text-slate-500 leading-snug">Наведите курсор в любую часть поля графика — порог выбирается по ближайшему Recall.</p>
    {manifest&&model?<LazyPlot height={580} render={()=><Loader key={`${manifest.directory}:${model.name}`} manifest={manifest} model={model}/>}/>:<div className="rounded-xl border border-border p-4 text-xs text-slate-500 leading-relaxed">{error||"Для этой модели нет индивидуальных прогнозов в текущем report.json. Данные другой модели не используются."}</div>}
  </div>;
}
