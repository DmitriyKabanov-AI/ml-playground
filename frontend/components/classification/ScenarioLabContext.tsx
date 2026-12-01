"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Card, CardTitle } from "@/components/ui/Card";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { Report, Model } from "./labTypes";

type State={report:Report|null; error:string|null; reload:()=>void; chosen:string|null; choose:(name:string|null)=>void; url:string};
const Context=createContext<State|null>(null);
export function ScenarioLabProvider({task,children}:{task:string;children:ReactNode}){
 const [report,setReport]=useState<Report|null>(null),[error,setError]=useState<string|null>(null),[attempt,setAttempt]=useState(0),[chosen,choose]=useState<string|null>(null);
 const url=`/artifacts/classification/${task}/lab.json`;
 useEffect(()=>{
  const ctrl=new AbortController();setReport(null);setError(null);
  fetch(url,{cache:"no-store",signal:ctrl.signal}).then(async r=>{if(!r.ok)throw Error(`HTTP ${r.status}`);return r.json() as Promise<Report>}).then(r=>{
   if(ctrl.signal.aborted)return;
   if(r.schema_version!==1||!r.models?.length||!r.classes?.length||!r.models.every(m=>m.test?.metrics&&m.validation?.metrics))throw Error("Несовместимый lab.json");
   setReport(r);
  }).catch(e=>{if(!ctrl.signal.aborted)setError(String(e))});return()=>ctrl.abort();
 },[url,attempt]);
 return <Context.Provider value={{report,error,reload:()=>setAttempt(x=>x+1),chosen,choose,url}}>{children}</Context.Provider>;
}
export function useScenarioLab(){return useContext(Context);}
export function findLabModel(report:Report|null|undefined,name:string|undefined):Model|undefined{
 // Compare exact names or documented Iris family aliases.
 if(!report||!name)return undefined;
 const direct=report.models.find(m=>m.name===name);
 if(direct)return direct;
 // Names in the original Iris export are abbreviated. This is an explicit
 // family-name mapping, not a claim that the two fitted models are identical.
 const aliases:Record<string,string>={LogReg:"Logistic Regression",RandomForest:"Random Forest",GradBoost:"Gradient Boosting"};
 return report.task==="iris"?report.models.find(m=>m.name===aliases[name]):undefined;
}
export function ExtendedModelChoices({active,onSelect,showBack=false}:{active?:string;onSelect?:(name:string)=>void;showBack?:boolean}){
 const state=useScenarioLab();if(!state)return null;
 if(!state.report)return <p className="text-xs text-slate-500">{state.error?<>Расширенные модели пока недоступны ({state.error}). Выполни экспорт lab.json. <button className="text-primary-500 underline" onClick={state.reload}>Повторить</button></>:"Загрузка расширенных моделей…"}</p>;
 return <div className="space-y-2">
  <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-slate-500">Расширенные модели · {state.report.models.length} обученных кандидатов (lab.json)</p>{showBack&&<button type="button" className="text-xs text-primary-500 underline" onClick={()=>state.choose(null)}>Вернуться к исходным моделям</button>}</div>
  <div className="flex flex-wrap gap-2">{state.report.models.map(m=><button type="button" key={m.name} aria-pressed={active===m.name} onClick={()=>onSelect?onSelect(m.name):state.choose(m.name)} className={`px-4 py-2 rounded-xl text-sm font-medium border transition-all ${active===m.name?"bg-indigo-500 text-white border-indigo-500 shadow-lg shadow-indigo-500/30":"border-border text-slate-500 hover:border-indigo-500/50"}`}>{m.name}{m.name===state.report?.best_model&&<span className="ml-2 text-[10px] opacity-80">best · val</span>}</button>)}</div>
 </div>;
}
// All scalar fields, including null / not available, are discoverable from the report.
export function metricEntries(values:Record<string,unknown>|null|undefined){return Object.entries(values??{}).filter(([,v])=>v===null||typeof v==="number"||typeof v==="boolean");}
function fmt(v:unknown){return typeof v==="number"&&Number.isFinite(v)?(Number.isInteger(v)&&Math.abs(v)>1?v.toLocaleString("ru-RU"):v.toFixed(5)):typeof v==="boolean"?String(v):"—";}
function MetricSet({heading,values}:{heading:string;values:Record<string,unknown>}){
 const entries=metricEntries(values);if(!entries.length)return null;
 return <div className="space-y-3"><h4 className="text-sm font-semibold">{heading} · {entries.length}</h4><div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">{entries.map(([k,v])=><Card key={k} className="!p-3" title={k}><CardTitle className="!normal-case !tracking-normal break-words">{k.replace(/_/g," ")}</CardTitle><p className="text-lg font-bold font-mono mt-1">{fmt(v)}</p></Card>)}</div></div>;
}
function ClassTable({rows,classes,heading="Все метрики по классам / меткам"}:{rows:Record<string,unknown>[];classes:string[];heading?:string}){
 if(!rows.length)return null;const keys=Array.from(new Set(rows.flatMap(r=>metricEntries(r).map(([k])=>k))));if(!keys.length)return null;
 return <Card><CardTitle>{heading}</CardTitle><div className="overflow-x-auto mt-3"><table className="w-full text-xs"><thead><tr><th className="text-left p-2">Класс</th>{keys.map(k=><th key={k} className="p-2 whitespace-nowrap">{k}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={i} className="border-t border-border"><td className="p-2 whitespace-nowrap">{classes[i]??i}</td>{keys.map(k=><td key={k} className="p-2 text-right font-mono">{fmt(r[k])}</td>)}</tr>)}</tbody></table></div></Card>;
}
export function AllMetrics({values,heading="Все рассчитанные метрики",labModel,split="test",children}:{values?:Record<string,unknown>;heading?:string;labModel?:Model;split?:"test"|"validation";children?:ReactNode}){
 const state=useScenarioLab();const [open,setOpen]=useState(false);
 const ev=labModel?.[split];const rows=ev?.per_class??[];
 
 return <div className="space-y-4"><button type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)} className="flex w-full items-center justify-center gap-2 rounded-xl border border-border py-3 text-sm font-medium text-primary-500 hover:bg-primary-500/5">{open?"Свернуть дополнительные метрики":"Показать все рассчитанные метрики"}{open?<ChevronUp size={16}/>:<ChevronDown size={16}/>}</button>{open&&<div className="space-y-5"><p className="text-xs text-slate-500">Отображаются все числовые показатели, сохранённые в отчётах. «—» означает, что показатель не определён или не рассчитан.</p>{values&&<MetricSet heading={heading} values={values}/>} {ev&&<><MetricSet heading={`lab.json · ${labModel?.name} · ${split} (фиксированное решение)`} values={ev.metrics}/><ClassTable rows={rows} classes={state?.report?.classes??[]}/>{(ev.probability?.length??0)>0&&<ClassTable heading="Вероятностные метрики по классам (OvR)" classes={state?.report?.classes??[]} rows={ev.probability.map(p=>({roc_auc:p.roc_auc,average_precision:p.average_precision,pr_auc_trapezoid:p.pr_auc_trapezoid,ks:p.ks,prevalence:p.prevalence}))}/>}</>}{labModel&&<MetricSet heading="Обучение и инференс" values={{train_rows:labModel.train_rows,train_seconds:labModel.train_seconds,inference_rows:labModel.inference_rows,inference_seconds:labModel.inference_seconds,...Object.fromEntries((labModel.cv_scores??[]).map((score,i)=>[`cv_fold_${i+1}`,score]))}}/>}{children}</div>}</div>;
}
function isRecord(x:unknown):x is Record<string,unknown>{return !!x&&typeof x==="object"&&!Array.isArray(x);}
function SavedMetricGroups({value,prefix,depth=0}:{value:Record<string,unknown>;prefix:string;depth?:number}){
 return <><MetricSet heading={prefix} values={value}/>{depth<3&&Object.entries(value).filter(([,v])=>isRecord(v)).map(([key,v])=><SavedMetricGroups key={key} value={v as Record<string,unknown>} prefix={`${prefix} / ${key}`} depth={depth+1}/>)}</>;
}
function OriginalSavedMetrics({model}:{model:Record<string,unknown>}){
 const groups=["metrics","fixed_05","val_best","at_f_thresholds","confusion_counts","roc_auc_per_class"];
 const per=model.per_class;
 const classes=isRecord(per)?Object.keys(per):Array.isArray(per)?per.map((r,i)=>isRecord(r)?String(r.class??r.label??i):String(i)):[];
 const rows=isRecord(per)?Object.values(per).filter(isRecord):Array.isArray(per)?per.filter(isRecord):[];
 return <><MetricSet heading="report.json · сохранённые скалярные показатели" values={model}/>{groups.map(k=>isRecord(model[k])?<SavedMetricGroups key={k} value={model[k] as Record<string,unknown>} prefix={`report.json · ${k}`}/>:null)}{rows.length>0&&<ClassTable heading="report.json · метрики по классам" classes={classes} rows={rows}/>}</>;
}
export function OriginalMetrics({name,values,originalModel}:{name:string;values:Record<string,unknown>;originalModel?:Record<string,unknown>}){
 const state=useScenarioLab();const model=findLabModel(state?.report,name);
 return <AllMetrics values={values} heading={`report.json · ${name} · текущие значения`} labModel={model}>{originalModel&&<OriginalSavedMetrics model={originalModel}/>} {!model&&<p className="text-xs text-slate-500">{state?.report?"Соответствующего эксперимента в lab.json нет. Выбери расширенную модель выше для её дополнительных метрик.":"Дополнительный отчёт lab.json ещё не загружен."}</p>}{model&&<p className="text-xs text-slate-500">Показатели двух отчётов приведены отдельно: выборка, параметры и порог эксперимента могут различаться. Метрики lab.json не меняются при настройке исходного порога.</p>}</AllMetrics>;
}
