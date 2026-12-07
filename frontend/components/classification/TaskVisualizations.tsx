"use client";
import { useState } from "react";
import { StageBadge } from "./SparkTimings";
import { Card, CardTitle } from "@/components/ui/Card";
import { Bars, Lines } from "./charts/LabCharts";
import { EChart } from "./charts/EChart";
import { LazyPlot } from "./charts/LazyPlot";
import { base, axis } from "./charts/options";
import type { EChartsOption } from "echarts";
import type { Model, Report, Evaluation } from "./labTypes";

export const GRID="grid grid-cols-1 lg:grid-cols-2 gap-5 [&>*]:min-w-0";
export const SELECT="rounded-lg border border-border bg-bg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 max-w-full [color-scheme:light] dark:[color-scheme:dark]";
const sum=(x:number[])=>x.reduce((a,b)=>a+b,0);
const ratio=(a:number,b:number)=>b>0?a/b:0;
const pct=(x:number)=>`${(100*x).toFixed(1)}%`;
const num=(x:number)=>x.toLocaleString("ru-RU");
type Dashboard={n?:number; actual_cooccurrence?:number[][];predicted_cooccurrence?:number[][];cardinality_matrix?:number[][];signed_errors?:{error:number;count:number}[];common_prefix_counts?:number[];tree_distance_counts?:number[]};
const dashboard=(e:Evaluation)=>(e as Evaluation & {dashboard?:Dashboard}).dashboard;
const square=(m:number[][]|undefined,k:number):m is number[][]=>!!m&&m.length===k&&m.every(r=>r.length===k&&r.every(v=>Number.isFinite(v)&&v>=0));
function Toggle({active,children,onClick}:{active:boolean;children:React.ReactNode;onClick:()=>void}){return <button type="button" aria-pressed={active} onClick={onClick} className={`rounded-lg px-3 py-2 text-xs font-medium border transition-colors ${active?"bg-indigo-500 text-white border-indigo-500":"border-border hover:bg-slate-500/10"}`}>{children}</button>}
function Stat({name,value}:{name:string;value:string}){return <div className="rounded-xl bg-slate-500/5 border border-border p-3"><p className="text-[10px] uppercase tracking-wide text-slate-500">{name}</p><p className="font-bold text-lg mt-1 tabular-nums">{value}</p></div>}
export function Heatmap({title,classes,matrix,mode="row",xTitle="Прогноз",yTitle="Факт",denominator,height=350}:{title:string;classes:string[];matrix:number[][];mode?:"row"|"count"|"total";xTitle?:string;yTitle?:string;denominator?:number;height?:number}){
 const n=classes.length,total=denominator??sum(matrix.map(sum));
 if(!square(matrix,n)||!n)return null;
 const data=matrix.flatMap((r,i)=>r.map((v,j)=>[j,i,mode==="count"?v:100*ratio(v,mode==="row"?sum(r):total),v]));
 const max=mode==="count"?Math.max(1,...data.map(r=>r[2])):100;
 const option:EChartsOption={...base,legend:{show:false},grid:{left:12,right:18,top:15,bottom:75,containLabel:true},tooltip:{trigger:"item",confine:true,renderMode:"richText",formatter:(p:any)=>{const a=p.data as number[];return `${classes[a[1]]} → ${classes[a[0]]}\n${num(a[3])}${mode==="count"?"":` · ${a[2].toFixed(1)}%`}`;}},xAxis:{...axis,type:"category",data:classes,name:xTitle,nameLocation:"middle",nameGap:38,axisLabel:{fontSize:10,interval:0,rotate:n>6?35:0,width:90,overflow:"truncate"}},yAxis:{...axis,type:"category",data:classes,inverse:true,name:yTitle,axisLabel:{fontSize:10,width:115,overflow:"truncate"}},visualMap:{min:0,max,dimension:2,orient:"horizontal",left:"center",bottom:2,inRange:{color:["#edf2ff","#a5b4fc","#4f46e5","#312e81"]},calculable:false},series:[{type:"heatmap",data,label:{show:n<=10,fontSize:10,formatter:(p:any)=>`{${p.data[2]/max>.55?"light":"dark"}|${mode==="count"?num(p.data[3]):`${Number(p.data[2]).toFixed(1)}%`}}`,rich:{light:{color:"#fff"},dark:{color:"#111827"}}},itemStyle:{borderWidth:1,borderColor:"rgba(148,163,184,.25)"},emphasis:{itemStyle:{borderColor:"#f59e0b",borderWidth:2}}}]};
 return <Card className="min-w-0"><CardTitle>{title}</CardTitle><StageBadge kind="test"/><LazyPlot height={height} render={()=> <EChart option={option} height={height} label={title}/>}/></Card>;
}
export function ArxivDashboard({report,model}:{report:Report;model:Model}){
 const [view,setView]=useState<"actual"|"predicted">("actual"),[tag,setTag]=useState(0);
 const ev=model.test,d=dashboard(ev),classes=report.classes,k=classes.length;
 const labelIndex=Math.min(tag,k-1),cm=ev.label_confusions?.[labelIndex];
 const valid=!!d&&square(d.actual_cooccurrence,k)&&square(d.predicted_cooccurrence,k)&&square(d.cardinality_matrix,k+1)&&typeof d.n==="number"&&d.n>0;
 const n=d?.n??report.split_sizes?.test??0;
 const rows=classes.map((name,i)=>{const a=ev.label_confusions?.[i];return {name,actual:a?sum(a[1]):null,predicted:a?a[0][1]+a[1][1]:null,missed:a?a[1][0]:null,false_positive:a?a[0][1]:null}});
 return <section className="space-y-4"><h2 className="text-base font-semibold">Анализ сочетаний тематических меток</h2><Card><div className="flex flex-wrap justify-between items-center gap-3"><div><CardTitle>Интерактивный анализ меток arXiv</CardTitle><StageBadge kind="test"/><p className="text-xs text-slate-500 mt-1">Независимые метки: одна статья может относиться к нескольким доменам.</p></div><select aria-label="Тематическая метка" className={SELECT} value={labelIndex} onChange={e=>setTag(Number(e.target.value))}>{classes.map((c,i)=><option key={c} value={i}>{c}</option>)}</select></div>{square(cm,2)&&<div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4"><Stat name="Правильно присвоена" value={num(cm[1][1])}/><Stat name="Пропущена" value={num(cm[1][0])}/><Stat name="Лишняя метка" value={num(cm[0][1])}/><Stat name="Recall" value={pct(ratio(cm[1][1],sum(cm[1])))}/></div>}<div className="flex flex-wrap gap-2 mt-4"><Toggle active={view==="actual"} onClick={()=>setView("actual")}>Фактические сочетания</Toggle><Toggle active={view==="predicted"} onClick={()=>setView("predicted")}>Сочетания прогноза</Toggle></div></Card>
 {valid&&d?<div className={GRID}><Heatmap title={view==="actual"?"Совместная встречаемость меток · факт":"Совместная встречаемость меток · прогноз"} classes={classes} matrix={(view==="actual"?d.actual_cooccurrence:d.predicted_cooccurrence)!} mode="total" denominator={n} xTitle="Метка" yTitle="Метка" height={390}/><Heatmap title="Число меток на статью · факт / прогноз" classes={Array.from({length:k+1},(_,i)=>String(i))} matrix={d.cardinality_matrix!} mode="row" height={390}/></div>:<Card><p className="text-xs text-slate-500">Для матриц совместной встречаемости и числа меток запусти обновлённый ноутбук 05. Остальные графики доступны по текущему lab.json.</p></Card>}
 <div className={GRID}><Bars name="Присвоение тематических меток" data={rows} keys={["actual","predicted"]}/><Bars name="Пропущенные и лишние метки" data={rows} keys={["missed","false_positive"]}/></div></section>;
}
export function ordinalErrors(cm:number[][]){const k=cm.length;return Array.from({length:2*k-1},(_,i)=>{const d=i-k+1;return {error:d,count:cm.reduce((s,row,a)=>s+row.reduce((t,v,b)=>t+(b-a===d?v:0),0),0)}})}
export function YelpDashboard({report,model}:{report:Report;model:Model}){
 const [mode,setMode]=useState<"row"|"count">("row"),[star,setStar]=useState(-1);
 const cm=model.test.confusion_matrix,k=report.classes.length;
 if(!square(cm,k))return null;
 const sel=star<0?cm:cm.map((r,i)=>i===star?r:r.map(()=>0)),nSel=sum(sel.map(sum)),err=ordinalErrors(sel),exact=err.find(r=>r.error===0)?.count??0,under=sum(err.filter(r=>r.error<0).map(r=>r.count)),over=sum(err.filter(r=>r.error>0).map(r=>r.count));
 const mae=ratio(sum(err.map(r=>Math.abs(r.error)*r.count)),nSel);
 const directional=report.classes.map((name,i)=>({name,Занижение:100*ratio(sum(cm[i].slice(0,i)),sum(cm[i])),Точно:100*ratio(cm[i][i],sum(cm[i])),Завышение:100*ratio(sum(cm[i].slice(i+1)),sum(cm[i]))}));
 return <section className="space-y-4"><h2 className="text-base font-semibold">Порядковая карта ошибок рейтинга</h2><Card><div className="flex flex-wrap justify-between items-center gap-3"><div><CardTitle>Направление и величина ошибки · 1–5 звёзд</CardTitle><StageBadge kind="test"/><p className="text-xs text-slate-500 mt-1">Фильтр влияет на показатели и распределение ошибок ниже. Матрица показывает все оценки.</p></div><select aria-label="Фактический рейтинг" className={SELECT} value={star} onChange={e=>setStar(Number(e.target.value))}><option value={-1}>Все рейтинги</option>{report.classes.map((c,i)=><option key={c} value={i}>{c}</option>)}</select></div><div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4"><Stat name="Точный рейтинг" value={nSel?pct(ratio(exact,nSel)):"—"}/><Stat name="Занижение" value={nSel?pct(ratio(under,nSel)):"—"}/><Stat name="Завышение" value={nSel?pct(ratio(over,nSel)):"—"}/><Stat name="MAE · звёзды" value={nSel?mae.toFixed(3):"—"}/></div><div className="flex gap-2 mt-4"><Toggle active={mode==="row"} onClick={()=>setMode("row")}>Доля в классе</Toggle><Toggle active={mode==="count"} onClick={()=>setMode("count")}>Количество</Toggle></div></Card><div className={GRID}><Heatmap title="Матрица рейтингов · факт / прогноз" classes={report.classes} matrix={cm} mode={mode}/><Bars name="Ошибка рейтинга · прогноз минус факт" data={err.map(r=>({name:r.error>0?`+${r.error}`:String(r.error),count:r.count}))} keys={["count"]}/><Bars name="Направление ошибок по фактическим звёздам, %" data={directional} keys={["Занижение","Точно","Завышение"]}/><Bars name="Расстояние ошибки · ordinal" data={Array.from({length:k},(_,i)=>({name:String(i),count:sum(err.filter(r=>Math.abs(r.error)===i).map(r=>r.count))}))} keys={["count"]}/><Bars name="Распределение рейтингов" data={report.classes.map((name,i)=>({name,actual:sum(cm[i]),predicted:sum(cm.map(r=>r[i]))}))} keys={["actual","predicted"]}/></div></section>;
}
export function hierarchyGroups(classes:string[],cm:number[][],prefix:string,depth:number){
 const paths=classes.map(c=>c.split(" > "));
 const pref=prefix?prefix.split(" > "):[];
 const inside=(p:string[])=>pref.every((x,i)=>p[i]===x);
 const group=(p:string[])=>inside(p)?p.slice(0,depth).join(" > "):"Вне выбранной ветви";
 const names=Array.from(new Set(paths.filter(inside).map(group)));
 if(paths.some(p=>!inside(p)))names.push("Вне выбранной ветви");
 const idx=paths.map(p=>names.indexOf(group(p))),matrix=names.map(()=>names.map(()=>0));
 cm.forEach((row,i)=>row.forEach((v,j)=>{if(idx[i]>=0&&idx[j]>=0)matrix[idx[i]][idx[j]]+=v}));
 return {names,matrix};
}
export function AmazonDashboard({report,model}:{report:Report;model:Model}){
 const [prefix,setPrefix]=useState(""),[mode,setMode]=useState<"row"|"count">("row");
 const classes=report.classes,cm=model.test.confusion_matrix,paths=classes.map(c=>c.split(" > "));
 if(!square(cm,classes.length))return null;
 const parts=prefix?prefix.split(" > "):[],depth=parts.length+1,validPaths=paths.filter(p=>parts.every((x,i)=>p[i]===x)),children=Array.from(new Set(validPaths.filter(p=>p.length>parts.length).map(p=>p.slice(0,depth).join(" > "))));
 const {names,matrix}=hierarchyGroups(classes,cm,prefix,depth);
 const actual=paths.map((p,i)=>parts.every((x,j)=>p[j]===x)?i:-1).filter(i=>i>=0);
 const count=sum(actual.map(i=>sum(cm[i]))),exact=sum(actual.map(i=>cm[i][i])),retained=sum(actual.map(i=>sum(actual.map(j=>cm[i][j]))));
 const short=names.map(n=>n==="Вне выбранной ветви"?n:n.split(" > ").slice(parts.length).join(" > ")||"(конечный путь)");
 const rows=names.map((name,i)=>({name:short[i],actual:sum(matrix[i]),predicted:sum(matrix.map(r=>r[i])),recall:100*ratio(matrix[i][i],sum(matrix[i]))}));
 const d=dashboard(model.test);
 return <section className="space-y-4"><h2 className="text-base font-semibold">Интерактивная таксономия · качество на каждом уровне</h2><Card><CardTitle>Дерево категорий выбранной модели</CardTitle><StageBadge kind="test"/><div className="flex flex-wrap gap-2 items-center mt-4"><button type="button" className="rounded-lg border border-border px-3 py-2 text-xs" onClick={()=>setPrefix("")}>Все категории</button>{parts.map((p,i)=><button type="button" key={i} className="rounded-lg border border-border px-3 py-2 text-xs" onClick={()=>setPrefix(parts.slice(0,i+1).join(" > "))}>› {p}</button>)}</div><div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 mt-4">{children.map(child=>{const ids=paths.map((p,i)=>child.split(" > ").every((x,j)=>p[j]===x)?i:-1).filter(i=>i>=0),n=sum(ids.map(i=>sum(cm[i]))),correct=sum(ids.map(i=>sum(ids.map(j=>cm[i][j])))),hasChildren=paths.some(p=>p.length>depth&&child.split(" > ").every((x,j)=>p[j]===x));return <button key={child} type="button" onClick={()=>setPrefix(child)} className="text-left rounded-xl border border-border p-3 hover:border-indigo-500/50"><span className="block text-sm font-semibold break-words">{child.split(" > ").pop()} {hasChildren?"›":""}</span><span className="block text-xs text-slate-500 mt-2">{num(n)} объектов · {n?pct(ratio(correct,n)):"—"} в ветви</span><span className="block h-1.5 rounded-full bg-slate-500/10 mt-2 overflow-hidden"><span className="block h-full bg-indigo-500" style={{width:pct(ratio(correct,n))}}/></span></button>})}</div><div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-4"><Stat name="Объектов в ветви" value={num(count)}/><Stat name="Остались в ветви" value={count?pct(ratio(retained,count)):"—"}/><Stat name="Точный полный путь" value={count?pct(ratio(exact,count)):"—"}/></div><p className="text-xs text-slate-500 mt-3">Дерево строится по выбранным train-классам, качество — по тестовой матрице. Категория «Вне выбранной ветви» учитывает ошибки маршрутизации.</p><div className="flex gap-2 mt-3"><Toggle active={mode==="row"} onClick={()=>setMode("row")}>Доли</Toggle><Toggle active={mode==="count"} onClick={()=>setMode("count")}>Количество</Toggle></div></Card><div className={GRID}><Heatmap title="Маршрутизация по ветвям" classes={short} matrix={matrix} mode={mode} height={Math.min(700,Math.max(350,short.length*25+100))}/><Bars name="Объекты по ветвям" data={rows} keys={["actual","predicted"]}/>{d?.common_prefix_counts?.length?<Bars name="Длина общего префикса пути" data={d.common_prefix_counts.map((v,i)=>({name:String(i),count:v}))} keys={["count"]}/>:null}{d?.tree_distance_counts?.length?<Bars name="Расстояние ошибки в дереве" data={d.tree_distance_counts.map((v,i)=>({name:String(i),count:v}))} keys={["count"]}/>:null}</div></section>;
}
type Rule={rule:string;terms:string[];support:number;signal_membership:number;background_membership:number};
type Membership={feature:string;points:{x:number;low:number;medium:number;high:number}[];centers:number[];sigma:number};
type Fuzzy={features:string[];terms:string[];membership_functions:Membership[];rules?:Rule[];rules_top?:Rule[];rule_count:number;class_prior_signal:number};
export function fuzzyInference(f:Fuzzy,values:number[]){
 const rules=f.rules??[];
 const active=rules.map(r=>{let firing=1;for(let i=0;i<f.features.length;i++){const m=f.membership_functions.find(p=>p.feature===f.features[i]);const term=r.terms.find(t=>t.startsWith(f.features[i]+"="))?.split("=").pop();const j=f.terms.indexOf(term??"");if(!m||j<0||!(m.sigma>0))return {...r,firing:0};firing*=Math.exp(-.5*((values[i]-m.centers[j])/m.sigma)**2)}return {...r,firing}});
 const den=sum(active.map(r=>r.firing));return {signal:den>1e-15?sum(active.map(r=>r.firing*r.signal_membership))/den:f.class_prior_signal,active:active.sort((a,b)=>b.firing-a.firing)};
}
function FuzzySimulator({f,threshold}:{f:Fuzzy;threshold:number|null|undefined}){
 const [override,setOverride]=useState<Record<string,number>>({});
 const members=f.features.map(name=>f.membership_functions.find(m=>m.feature===name));
 if(!f.rules?.length||f.rules.length!==f.rule_count||!members.every(m=>m&&m.centers.length===3&&m.sigma>0&&m.points.length))return <Card><p className="text-sm text-slate-500">Для симулятора нужен новый lab.json со всеми {f.rule_count} правилами. Выполни ноутбук 08.</p></Card>;
 const vals=members.map((m,i)=>override[f.features[i]]??m!.centers[1]);
 const {signal,active}=fuzzyInference(f,vals);
 return <Card><div className="flex flex-wrap justify-between items-center gap-3"><div><CardTitle>Симулятор нечёткого вывода HIGGS</CardTitle><StageBadge kind="fuzzy"/><p className="text-xs text-slate-500 mt-1">Отдельная обученная Fuzzy Rule-Based Classifier. Сценарные значения, не новые наблюдения.</p></div><button type="button" className="rounded-lg border border-border px-3 py-2 text-xs" onClick={()=>setOverride({})}>Сброс</button></div><div className="grid lg:grid-cols-2 gap-6 mt-5"><div className="space-y-5">{members.map((m,i)=>{const p=m!,min=p.points[0].x,max=p.points[p.points.length-1].x,x=vals[i];return <div key={p.feature}><div className="flex justify-between gap-2 text-sm"><label htmlFor={`fuzzy-${i}`} className="break-all">{p.feature}</label><b className="font-mono">{x.toFixed(3)}</b></div><input id={`fuzzy-${i}`} type="range" className="w-full accent-indigo-500" min={min} max={max} step={Math.max((max-min)/300,1e-7)} disabled={min===max} value={x} onChange={e=>setOverride(v=>({...v,[p.feature]:Number(e.target.value)}))}/><div className="grid grid-cols-3 gap-2">{f.terms.map((t,j)=>{const mu=Math.exp(-.5*((x-p.centers[j])/p.sigma)**2);return <div key={t} className="text-xs text-slate-500">{t} · {mu.toFixed(3)}<div className="h-1 rounded-full bg-slate-500/10 mt-1 overflow-hidden"><div className="h-full bg-indigo-500" style={{width:pct(mu)}}/></div></div>})}</div></div>})}</div><div className="space-y-3"><Stat name="μ(signal)" value={signal.toFixed(4)}/><Stat name="μ(background)" value={(1-signal).toFixed(4)}/><div className="flex h-4 rounded-full overflow-hidden"><div className="bg-indigo-500" style={{width:pct(signal)}}/><div className="bg-slate-500/40 flex-1"/></div><p className="text-sm font-semibold">{typeof threshold==="number"?`${signal>=threshold?"Signal":"Background"} · порог ${threshold.toFixed(3)}`:"Порог не сохранён"}</p><p className="text-xs text-slate-500">Степени поддержки, а не калиброванные вероятности.</p></div></div><div className="mt-5 border-t border-border pt-4"><CardTitle>Активированные правила</CardTitle>{active.slice(0,5).map(r=><div key={r.rule} className="grid grid-cols-[1fr_auto] gap-2 py-2 border-b border-border text-xs"><span className="break-words">{r.terms.join(" · ")}</span><b className="font-mono">{r.firing.toFixed(4)}</b></div>)}</div></Card>;
}
export function HiggsDashboard({report}:{report:Report}){
 const f=(report as Report & {fuzzy?:Fuzzy}).fuzzy;
 if(!f)return null;
 const fuzzyModel=report.models.find(m=>/fuzzy rule/i.test(m.name));
 return <section className="space-y-4"><h2 className="text-base font-semibold">Нечёткий вывод · membership functions и правила</h2><FuzzySimulator f={f} threshold={fuzzyModel?.test.threshold}/><div className={GRID}>{(f.membership_functions??[]).map(m=><Lines key={m.feature} name={`Функции принадлежности · ${m.feature}`} data={m.points} x="x" keys={["low","medium","high"]} />)}{(f.rules_top??[]).length>0&&<Bars name="Наиболее поддержанные правила · train" data={(f.rules_top??[]).map(r=>({name:r.rule,support:r.support}))} keys={["support"]}/>}<Bars name="Степени принадлежности по правилам · train" data={(f.rules_top??[]).map(r=>({name:r.rule,signal:r.signal_membership,background:r.background_membership}))} keys={["signal","background"]}/></div></section>;
}
