"use client";
import { Card, CardTitle } from "@/components/ui/Card";
import { StageBadge, timingKind } from "../SparkTimings";
import { EChart } from "./EChart";
import { LazyPlot } from "./LazyPlot";
import { axis, base, palette, format } from "./options";
import type { EChartsOption } from "echarts";
import { useState, type ReactNode } from "react";
type Point=Record<string,number|null>;
type Row=Record<string,string|number|null>;
export function Lines({name,data,x,keys,diagonal=false,reference,unit=false,intro}:{name:string;data:Point[];x:string;keys:string[];diagonal?:boolean;reference?:number;unit?:boolean;intro?:ReactNode}) {
 const makeOption=():EChartsOption=>({...base,xAxis:{...axis,type:"value",name:x,nameLocation:"middle",nameGap:24,min:unit?0:undefined,max:unit?1:undefined,scale:!unit},yAxis:{...axis,type:"value",min:unit?0:undefined,max:unit?1:undefined,scale:!unit},series:[...keys.map((k,i)=>({name:k.replace(/_/g," "),type:"line" as const,data:data.filter(r=>r[x]!=null&&Number.isFinite(r[x])).map(r=>[r[x],r[k]??null]),showSymbol:false,connectNulls:false,lineStyle:{width:2.2,color:palette[i%palette.length]},...(i===0&&reference!=null?{markLine:{silent:true,symbol:"none",lineStyle:{color:"#94a3b8",type:"dashed" as const},data:[{yAxis:reference}],label:{show:true}}}: {})})),...(diagonal?[{name:"Baseline",type:"line" as const,data:[[0,0],[1,1]],showSymbol:false,lineStyle:{type:"dashed" as const,color:"#94a3b8"}}]:[])]});
 return <Card>{intro}<CardTitle className={intro?"mt-5":undefined}>{name}</CardTitle><StageBadge kind={timingKind(name)}/>{data.length&&keys.length?<LazyPlot height={300} render={()=> <EChart option={makeOption()} height={300} label={name}/>}/>:<p className="text-xs text-slate-500 mt-4">Нет данных для этого графика.</p>}</Card>;
}
export function Bars({name,data,keys,height}:{name:string;data:Row[];keys:string[];height?:number}) {
 const horizontal=data.length>8||data.some(r=>String(r.name).length>20);
 const chartHeight=height??(horizontal?Math.max(300,Math.min(1000,data.length*28+90)):300);
 const cat={...axis,type:"category" as const,data:data.map(r=>String(r.name)),axisLabel:{fontSize:10,interval:0,rotate:horizontal?0:data.length>5?25:0,width:horizontal?160:110,overflow:"truncate" as const},inverse:horizontal};
 const value={...axis,type:"value" as const};
 const makeOption=():EChartsOption=>({...base,tooltip:{...base.tooltip as object,trigger:"axis",axisPointer:{type:"shadow"}},grid:{left:10,right:20,top:30,bottom:50,containLabel:true},xAxis:horizontal?value:cat,yAxis:horizontal?cat:value,series:keys.map((k,i)=>({name:k.replace(/_/g," "),type:"bar",barMaxWidth:34,data:data.map(r=>typeof r[k]==="number"?r[k] as number:null),itemStyle:{color:palette[i%palette.length],borderRadius:horizontal?[0,5,5,0]:[5,5,0,0]}}))});
 return <Card><CardTitle>{name}</CardTitle><StageBadge kind={timingKind(name)}/>{data.length?<LazyPlot height={chartHeight} render={()=> <EChart option={makeOption()} height={chartHeight} label={name}/>}/>:<p className="text-xs text-slate-500 mt-4">Нет данных.</p>}</Card>;
}
type Boundary={x:number[];y:number[];surfaces:Record<string,number[]>;points:{x:number;y:number;label:number}[]};
export function DecisionBoundary({data,classes}:{data:Boundary;classes:string[]}){
 const names=Object.keys(data.surfaces);const [selected,setSelected]=useState(names[0]??"");const a=data.surfaces[selected]??data.surfaces[names[0]]??[];const nx=data.x.length;
 // Native custom series draws each PCA decision-grid cell in true coordinate space.
 const dx=nx>1?Math.abs(data.x[1]-data.x[0]):1,dy=data.y.length>1?Math.abs(data.y[1]-data.y[0]):1;
 const makeOption=():EChartsOption=>({...base,xAxis:{...axis,type:"value",name:"PC1",scale:true},yAxis:{...axis,type:"value",name:"PC2",scale:true},tooltip:{trigger:"item",confine:true,renderMode:"richText",valueFormatter:format},series:[{name:"Граница",type:"custom",silent:true,data:a.map((c,i)=>[data.x[i%nx],data.y[Math.floor(i/nx)],c]),encode:{x:0,y:1},renderItem:(_params,api)=>{const coord=api.coord([api.value(0),api.value(1)]);const size=api.size?.([dx,dy]) as number[]|undefined;const w=Math.abs(size?.[0]??1),h=Math.abs(size?.[1]??1);return {type:"rect",shape:{x:coord[0]-w/2,y:coord[1]-h/2,width:w+.25,height:h+.25},style:{fill:palette[Number(api.value(2))%palette.length],opacity:.19}};},tooltip:{show:false},z:1},...classes.map((c,i)=>({name:c,type:"scatter" as const,data:data.points.filter(p=>p.label===i).map(p=>[p.x,p.y]),symbolSize:9,itemStyle:{color:palette[i%palette.length],borderColor:"#fff",borderWidth:1},z:3}))]});
 return <Card><CardTitle>Decision boundary · PCA 2D</CardTitle><StageBadge kind="diagnostics"/><select className="rounded-lg border border-border bg-slate-500/5 px-3 py-2 text-xs mt-3" value={selected} onChange={e=>setSelected(e.target.value)}>{names.map(n=><option key={n}>{n}</option>)}</select>{nx&&a.length?<LazyPlot height={360} render={()=> <EChart option={makeOption()} height={360} label="Граница решений PCA"/>}/>:<p className="text-xs text-slate-500">Нет данных.</p>}<p className="text-xs text-slate-500 mt-2">Диагностические модели обучены отдельно в пространстве двух компонент; точки — test.</p></Card>;
}
