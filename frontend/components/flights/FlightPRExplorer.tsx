"use client";
import {useEffect,useMemo,useState,type ReactNode} from "react";
import type {EChartsOption} from "echarts";
import {EChart} from "../classification/charts/EChart";
import {axis,base} from "../classification/charts/options";
import {LazyPlot} from "../classification/charts/LazyPlot";
import {parseManifest,useEvents,useScores,scoreAt,type Events,type Manifest,type ExplorerModel,type Score} from "../classification/explorers/EventExplorerData";

// Exact counts on the saved score grid, using the full independent test split.
// A single pass per model; no sorting or per-hover scanning of individual flights.
type Point = {threshold:number;recall:number;precision:number;tp:number;fp:number;fn:number};
export function createPRScan(data:Events,scores:Score){
  const {manifest:m,rows}=data,b=m.bins,w=m.columns.length,y=m.columns.indexOf("label");
  if(y<0||rows.length!==m.count*w||typeof scores!=="number"&&scores.length!==m.count)throw Error("Несовместимые данные рейсов и модели");
  const neg=new Uint32Array(b+1),pos=new Uint32Array(b+1);
  let done=0,positives=0;
  return {
    scan(limit:number){
      const end=Math.min(m.count,done+limit);
      for(;done<end;done++){
        const s=scoreAt(scores,done),label=rows[done*w+y];
        if(!Number.isFinite(s)||s<0||s>1||(label!==0&&label!==1))throw Error("Некорректная вероятность или фактический класс");
        let k=Math.min(b,Math.floor(s*b));
        // Compare the actual float64 score with the represented threshold.
        if(k>0&&s<k/b)k--;
        if(k<b&&s>=(k+1)/b)k++;
        if(label===1){pos[k]++;positives++;}else neg[k]++;
      }
      return done;
    },
    finish():Point[]{
      if(done!==m.count)throw Error("Неполный проход test");
      if(!positives)return [];
      let tp=0,fp=0;const points:Point[]=[];
      for(let k=b;k>=0;k--){
        tp+=pos[k];fp+=neg[k];
        if(!(tp+fp))continue; // precision is undefined when no flight is selected
        points.push({threshold:k/b,recall:tp/positives,precision:tp/(tp+fp),tp,fp,fn:positives-tp});
      }
      return points;
    }
  };
}
const escapeHTML=(v:unknown)=>String(v??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
const num=(n:number)=>n.toLocaleString("ru-RU");
const percent=(n:number)=>(n*100).toFixed(2)+"%";
export function tooltipHTML(p:Point,name:string){
  return `<div style="font:11px/1.45 Inter,system-ui,sans-serif;white-space:normal;width:236px;max-width:100%;color:#e2e8f0;box-sizing:border-box">
    <div style="font-size:10px;color:#94a3b8;overflow-wrap:anywhere">${escapeHTML(name)} · test</div>
    <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;margin:6px 0;font-variant-numeric:tabular-nums">
      ${[["Порог ≥",p.threshold.toFixed(3)],["Recall",percent(p.recall)],["Precision",percent(p.precision)]].map(([label,value])=>`<div style="padding:5px 4px;border:1px solid #334155;border-radius:6px;text-align:center"><div style="font-size:9px;color:#94a3b8">${label}</div><b style="font-size:12px">${value}</b></div>`).join("")}
    </div>
    <div style="display:grid;gap:4px;font-variant-numeric:tabular-nums;padding:3px 0">
      <div style="display:flex;justify-content:space-between;gap:8px"><span>Отобрано</span><b>${num(p.tp+p.fp)}</b></div>
      <div style="display:flex;justify-content:space-between;gap:8px"><span>FP · ложные тревоги</span><b style="color:#fda4af;text-align:right">${num(p.fp)} (${percent(p.fp/(p.tp+p.fp))})</b></div>
      <div style="display:flex;justify-content:space-between;gap:8px"><span>FN · пропуски</span><b style="color:#fda4af;text-align:right">${num(p.fn)} (${percent(p.fn/(p.tp+p.fn))})</b></div>
    </div></div>`;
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
function PRChart({data,scores,model,prevalence,color}:{data:Events;scores:Score;model:ExplorerModel;prevalence:number;color:string}){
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
      // not hit-testing individual symbols. Keep the compact tooltip opposite the cursor.
      position:(point,_params,_dom,_rect,size)=>[Math.max(0,Math.min(size.viewSize[0]-size.contentSize[0],point[0]<size.viewSize[0]/2?size.viewSize[0]-size.contentSize[0]-4:4)),Math.max(0,Math.min(size.viewSize[1]-size.contentSize[1],point[1]-size.contentSize[1]/2))],
      formatter:(params)=>{const p=pointAtRecall(params,points);return p?tooltipHTML(p,model.name):"";}},
    series:[{type:"line",name:model.name,showSymbol:true,symbol:"circle",symbolSize:5,lineStyle:{color,width:2.5},itemStyle:{color},markLine:{silent:true,symbol:"none",label:{show:false},lineStyle:{color:"#94a3b8",type:"dashed",width:1},data:[{yAxis:prevalence}]},emphasis:{scale:true},data:points?.map(p=>[p.recall,p.precision,p.threshold])??[],encode:{x:0,y:1,tooltip:[2]}}]
  }),[points,model.name,prevalence,color]);
  return <div className="w-full min-w-0 space-y-3">
    {error?<div className="rounded-xl border border-rose-500/30 p-4 text-xs text-rose-500">Не удалось построить PR: {error}</div>:!points?<div className="h-[520px] rounded-xl bg-slate-500/5 flex flex-col gap-3 justify-center items-center text-xs text-slate-500" role="status">Обработка test · {Math.round(progress*100)}%<div className="w-1/2 h-1 rounded-full bg-slate-500/10 overflow-hidden"><div className="h-full bg-indigo-500" style={{width:`${progress*100}%`}}/></div></div>:points.length?<EChart option={option} height={520} className="w-full" label="PR-кривая выбранной модели · порог и ошибки на test"/>:<p className="text-xs text-slate-500 p-4">В test нет положительных меток. Recall не определён.</p>}
  </div>;
}
function Loader({manifest,model,prevalence,color}:{manifest:Manifest;model:ExplorerModel;prevalence:number;color:string}){
  const events=useEvents(manifest,true),scores=useScores(manifest,model,true),error=events.error||scores.error;
  if(error)return <div className="rounded-xl border border-border p-4 text-xs space-y-3"><p className="text-rose-500">Не удалось загрузить индивидуальный test: {error}</p><button className="rounded-lg border border-border px-3 py-2" type="button" onClick={()=>{events.retry();scores.retry();}}>Повторить</button></div>;
  if(!events.data||scores.scores===null)return <div className="h-[520px] rounded-xl bg-slate-500/5 flex items-center justify-center p-4 text-center text-xs text-slate-500" role="status">Загрузка рейсов и прогнозов выбранной модели…</div>;
  return <PRChart key={model.name} data={events.data} scores={scores.scores} model={model} prevalence={prevalence} color={color}/>;
}
export default function FlightPRExplorer({raw,expected,modelName,prevalence,color,fallback}:{raw:unknown;expected:number;modelName:string;prevalence:number;color:string;fallback:ReactNode}){
  const {manifest,error}=useMemo(()=>parseManifest(raw,"flight_delays",expected),[raw,expected]);
  const model=manifest?.models.find(m=>m.name===modelName);
  return <div className="w-full min-w-0">
    {manifest&&model?<LazyPlot height={520} render={()=><Loader key={manifest.directory} manifest={manifest} model={model} prevalence={prevalence} color={color}/>}/>:<>
      <p className="mt-2 text-[11px] text-slate-500 leading-relaxed">{error||"Для этой модели нет индивидуальных прогнозов в текущем report.json."} Показана сохранённая PR-кривая; точные пороги и FP/FN недоступны.</p>
      {fallback}
    </>}
  </div>;
}
