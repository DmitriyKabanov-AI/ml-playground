"use client";
/** Classification-only chart descriptions. These are configuration markers,
 * not Recharts components. The single renderer builds native Apache ECharts
 * options only after the user expands a plot. */
import { Children, Fragment, isValidElement, useState, type ReactElement, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { EChartsOption } from "echarts";
import { EChart } from "./EChart";
import { base, axis, format, palette } from "./options";

type Spec = {children?:ReactNode;formatter?:(...args:any[])=>any;labelFormatter?:(value:any)=>any;tickFormatter?:(value:any)=>any;shape?:any;[name:string]:any};
function marker(name:string){const Marker=(_props:Spec)=>null;Marker.displayName=name;return Marker;}
export const BarChart=marker("BarChart"),LineChart=marker("LineChart"),ScatterChart=marker("ScatterChart"),Bar=marker("Bar"),Line=marker("Line"),Scatter=marker("Scatter"),XAxis=marker("XAxis"),YAxis=marker("YAxis"),ZAxis=marker("ZAxis"),CartesianGrid=marker("CartesianGrid"),Tooltip=marker("Tooltip"),Legend=marker("Legend"),Cell=marker("Cell"),ReferenceLine=marker("ReferenceLine"),ReferenceDot=marker("ReferenceDot"),LabelList=marker("LabelList");
type Node=ReactElement<Spec>;
function nodes(children:ReactNode):Node[]{return Children.toArray(children).flatMap(c=>!isValidElement<Spec>(c)?[]:c.type===Fragment?nodes(c.props.children):[c]);}
const propsOf=(list:Node[],kind:unknown)=>list.find(n=>n.type===kind)?.props??{};
const toNum=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)?v:null;
function rangeValue(v:any,edge:"min"|"max"){return typeof v==="number"||v==="dataMin"||v==="dataMax"?v:typeof v==="function"?(e:{min:number;max:number})=>v(e[edge]):undefined;}
function makeAxis(p:Spec,category:boolean,data:any[],inverse=false){
 const tickFormatter=p.tickFormatter;
 return {...axis,type:category?"category":p.scale==="log"?"log":"value",...(category?{data:data.map(r=>String(r[p.dataKey]??"")),inverse}:{}),show:!p.hide,min:category?undefined:rangeValue(p.domain?.[0],"min"),max:category?undefined:rangeValue(p.domain?.[1],"max"),name:p.label?.value??p.name??undefined,nameLocation:"middle",nameGap:28,axisLabel:{...axis.axisLabel,fontSize:p.tick?.fontSize??10,rotate:typeof p.angle==="number"?-p.angle:0,interval:category&&p.interval===0?0:undefined,formatter:tickFormatter?((v:any)=>String(tickFormatter(v))):p.unit?((v:any)=>`${v}${p.unit}`):undefined},scale:p.domain===undefined&&!category&&p.type==="number"};
}
export function buildScenarioOption(node:Node):EChartsOption{
 const p=node.props, list=nodes(p.children), data:Array<Record<string,any>>=p.data??[];
 const isScatter=node.type===ScatterChart, horizontal=p.layout==="vertical", xp=propsOf(list,XAxis),yp=propsOf(list,YAxis),tip=propsOf(list,Tooltip);
 const xCategory=!isScatter&&(horizontal?false:xp.type!=="number"),yCategory=!isScatter&&horizontal;
 const series:any[]=list.filter(n=>[Bar,Line,Scatter].includes(n.type as any)).map((n,i)=>{
  const s=n.props, color=s.fill??s.stroke??s.line?.stroke??palette[i%palette.length], rows:Array<Record<string,any>>=s.data??data, name=s.name??String(s.dataKey??`Серия ${i+1}`);
  if(n.type===Scatter){const line=!!s.line;return {type:line?"line":"scatter",name,showSymbol:line?!s.shape:true,symbolSize:line?5:9,data:rows.map(r=>({value:[toNum(r[xp.dataKey]),toNum(r[yp.dataKey])],raw:r})),lineStyle:{color,width:s.line?.strokeWidth??2,opacity:s.line?.strokeOpacity??1,type:s.line?.strokeDasharray?"dashed":"solid"},itemStyle:{color},connectNulls:false};}
  const cells=nodes(s.children).filter(v=>v.type===Cell),label=propsOf(nodes(s.children),LabelList),bar=n.type===Bar;
  return {type:bar?"bar":"line",name,stack:s.stackId,barMaxWidth:34,showSymbol:!!s.dot,symbolSize:typeof s.dot==="object"?(s.dot.r??3)*2:5,smooth:false,connectNulls:false,lineStyle:{color,width:s.strokeWidth??2},itemStyle:{color,borderRadius:bar?s.radius:undefined},data:rows.map((r,j)=>{
   const v=toNum(r[s.dataKey]), c=cells[j]?.props;
   const value=xCategory||yCategory?v:[toNum(r[xp.dataKey]),v];return {value,raw:r,...(c?{itemStyle:{color:c.fill??color,opacity:c.fillOpacity??1,borderColor:c.stroke,borderWidth:c.strokeWidth??0,borderRadius:s.radius}}:{})};
  }),label:label.dataKey?{show:true,position:horizontal?"right":"top",fontSize:label.fontSize??10,formatter:(v:any)=>label.formatter?.(v.data?.raw?.[label.dataKey])??format(v.data?.raw?.[label.dataKey])}:undefined};
 });
 const refs=list.filter(n=>n.type===ReferenceLine).map(n=>n.props);
 if(series.length&&refs.length){series[0].markLine={silent:true,symbol:["none","none"],precision:5,data:refs.flatMap<any>(r=>{
  const style={lineStyle:{color:r.stroke??"#94a3b8",width:r.strokeWidth??1.4,type:r.strokeDasharray?"dashed":"solid"},label:{show:!!r.label?.value,formatter:r.label?.value??"",position:"insideEndTop"}};
  if(Array.isArray(r.segment))return [[{coord:[r.segment[0].x,r.segment[0].y],...style},{coord:[r.segment[1].x,r.segment[1].y]}]];
  return [{...(r.x!==undefined?{xAxis:r.x}:{yAxis:r.y}),...style}];
 })};}
 // Native ECharts markPoint preserves the selected PR operating point and
 // F-beta optima, including their coordinates, colors and border styling.
 const dots=list.filter(n=>n.type===ReferenceDot).map(n=>n.props)
  .filter(r=>(typeof r.x==="number"&&Number.isFinite(r.x)||typeof r.x==="string")&&
             (typeof r.y==="number"&&Number.isFinite(r.y)||typeof r.y==="string"));
 if(series.length&&dots.length){
  series[0].markPoint={silent:true,symbol:"circle",label:{show:false},data:dots.map(r=>({
   coord:[r.x,r.y],symbolSize:typeof r.r==="number"&&Number.isFinite(r.r)?Math.max(1,2*r.r):10,
   itemStyle:{color:r.fill??"#6366f1",borderColor:r.stroke??"#ffffff",borderWidth:r.strokeWidth??1.5}
  }))};
 }
 const showLegend=list.some(n=>n.type===Legend), hasNumericBoth=!xCategory&&!yCategory;
 // Plain richText tooltips prevent HTML injection from external datasets.
 const formatter=(params:any)=>{
  const values=Array.isArray(params)?params:[params]; if(!values.length)return "";
  const first=values[0],heading=tip.labelFormatter?tip.labelFormatter(first.axisValue??first.name):first.axisValueLabel??first.name??"";
  return [String(heading),...values.map((entry:any)=>{
   const raw=entry.data?.raw, rawValue=entry.value, v=Array.isArray(rawValue)?rawValue[1]:rawValue;
   const spec=list.filter(n=>[Bar,Line,Scatter].includes(n.type as any))[entry.seriesIndex]?.props;
   let result:any;try{result=tip.formatter?.(v,spec?.dataKey??entry.seriesName,{payload:raw});}catch{result=undefined;}
   return Array.isArray(result)?`${String(result[1])}: ${String(result[0])}`:`${entry.seriesName}: ${result??format(v)}`;
  })].filter(Boolean).join("\n");
 };
 return {...base,grid:{left:10,right:24,top:25,bottom:showLegend?48:32,containLabel:true},legend:{...base.legend as object,show:showLegend},tooltip:{trigger:hasNumericBoth&&isScatter?"item":"axis",renderMode:"richText",confine:true,formatter},xAxis:makeAxis(xp,xCategory,data),yAxis:makeAxis(yp,yCategory,data,yCategory),series} as EChartsOption;
}
function OpenChart({node,height}:{node:Node;height:number}){return <EChart option={buildScenarioOption(node)} height={height} label="График исходного сценария"/>;}
export function ResponsiveContainer({children,height=300}:{children:ReactNode;height?:number|string;width?:number|string}){
 const [open,setOpen]=useState(false);const node=nodes(children)[0];if(!node)return null;
 return <div className="mt-3 space-y-3"><button type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)} className="flex w-full items-center justify-center gap-2 rounded-xl border border-border py-2.5 text-xs font-medium text-primary-500 hover:bg-primary-500/5">{open?"Скрыть график":"Показать график"}{open?<ChevronUp size={15}/>:<ChevronDown size={15}/>}</button>{open&&<OpenChart node={node} height={typeof height==="number"?height:300}/>}</div>;
}
