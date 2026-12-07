"use client";
import { createContext, useContext, type ReactNode } from "react";
import { Card, CardTitle } from "@/components/ui/Card";
import type { Model, Report } from "./labTypes";

type SparkMeta = { mode?:string; spark_version?:string; master?:string; app_id?:string; cores?:number; executor_cores?:number; executor_memory?:string; driver_memory?:string; default_parallelism?:number; shuffle_partitions?:number; data_fraction?:number; shared_dir?:string };
type TimedReport=Report&{spark_info?:SparkMeta;stage_timings?:Record<string,number>;timings?:Record<string,number>;evaluation_timings?:Record<string,{validation?:number;test?:number}>;scientific_explorer?:{timings?:{fit:number;project:number;export:number}}};
type Kind="test"|"split"|"eda"|"fuzzy"|"membership"|"train"|"inference"|"comparison"|"projection"|"summary"|"diagnostics";
const Context=createContext<{report:TimedReport;model:Model}|null>(null);
const valid=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v)&&v>=0;
export const formatStageTime=(v:unknown)=>!valid(v)?"—":v<60?`${v.toFixed(v<10?2:1)} с`:v<3600?`${Math.floor(v/60)} мин ${Math.floor(v%60)} с`:`${Math.floor(v/3600)} ч ${Math.floor(v%3600/60)} мин ${Math.floor(v%60)} с`;
function phases(report:TimedReport){return report.stage_timings??report.timings??{};}
function pickPhase(report:TimedReport,re:RegExp){return Object.entries(phases(report)).find(([n,t])=>re.test(n)&&valid(t));}
function measured(report:TimedReport,model:Model,kind:Kind):{name:string;time:number}|null{
 const t=report.evaluation_timings?.[model.name], old=report.timings?.[model.name];
 const find=(r:RegExp)=>{const a=pickPhase(report,r);return a?{name:a[0],time:a[1]}:null;};
 switch(kind){
  case "test":return valid(t?.test)?{name:"Оценка test (весь этап)",time:t.test}:valid(old)?{name:"Обучение и оценка модели (весь этап)",time:old}:null;
  case "split":return find(/распределение меток|разбиение.*распределение/i)??find(/разбиение/i);
  case "eda":return report.task==="amazon_hierarchical"?(find(/TF-IDF и Train cap/i)??find(/^EDA/i)):(find(/^EDA/i)??find(/чтение и очистка/i));
  case "membership":return find(/функции принадлежности/i);
  case "fuzzy":return find(/правила fuzzy/i)??find(/функции принадлежности/i);
  case "train":return valid(model.train_seconds)?{name:"Обучение выбранной модели",time:model.train_seconds}:null;
  case "inference":return valid(model.inference_seconds)?{name:"Инференс выбранной модели",time:model.inference_seconds}:null;
  case "projection":{const v=report.scientific_explorer?.timings?.project;return valid(v)?{name:"Проекция test",time:v}:find(/проекция test/i);}
  default:return null;
 }
}
export function timingKind(title:string):Kind{
 if(/Spark · время этапов|время этапов/i.test(title))return "summary";
 if(/частоты меток по выборкам|распределение классов по выборкам/i.test(title))return "split";
 if(/распределение по корневым|наиболее частых конечных/i.test(title))return "eda";
 if(/функции принадлежности/i.test(title))return "membership";
 if(/правилам · train|правила · train|поддержанные правила/i.test(title))return "fuzzy";
 if(/время обучения моделей|время инференса|сравнение основных|изменение качества после validation|validation \/ контрольная/i.test(title))return "comparison";
 if(/важность признаков/i.test(title))return "train";
 if(/learning curve|validation curve|PDP|SHAP|Optuna|CV train|bootstrap/i.test(title))return "diagnostics";
 return "test";
}
export function SparkTimingScope({report,model,children}:{report:Report;model:Model;children:ReactNode}){return <Context.Provider value={{report,model}}>{children}</Context.Provider>;}
export function StageBadge({kind="test"}:{kind?:Kind}){
 const ctx=useContext(Context);if(!ctx)return null;
 const {report,model}=ctx,s=report.spark_info,mode=s?.mode==="local"?"Spark local":"Spark";
 if(kind==="comparison"||kind==="summary")return <div className="mt-2 text-[10px] text-slate-500 inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-1" title="Сохранённые времена этапов; время построения графика в браузере не измеряется"><span className="h-1.5 w-1.5 rounded-full bg-indigo-400"/>{mode} · времена по этапам/моделям в отчёте</div>;
 const value=measured(report,model,kind);
 return <div className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-md border border-border px-2 py-1 text-[10px] text-slate-500" title={value?"Фактическое wall-clock время этапа ноутбука, включая связанные Spark-действия; не время построения отдельного графика":"В сохранённом отчёте нет отдельного измерения этого этапа"}><span className={`h-1.5 w-1.5 shrink-0 rounded-full ${value?"bg-emerald-500":"bg-slate-400"}`}/><span className="break-words">{mode} · {value?`${value.name}: ${formatStageTime(value.time)}`:"время этапа не записано"}</span></div>;
}
export function SparkTimingCard({report,model}:{report:Report;model:Model}){
 const r=report as TimedReport,s=r.spark_info,rows=Object.entries(phases(r)).filter(([,v])=>valid(v));
 const selected=r.evaluation_timings?.[model.name];
 const vals:[string,unknown][]=[["Версия",s?.spark_version],["Режим",s?.mode],["Ядра",s?.executor_cores??s?.cores],["Executor memory",s?.executor_memory],["Driver memory",s?.driver_memory],["Parallelism",s?.default_parallelism],["Shuffle partitions",s?.shuffle_partitions],["Доля корпуса",valid(s?.data_fraction)?`${(s!.data_fraction!*100).toFixed(1)}%`:undefined]];
 const modelRows=r.models.flatMap(m=>{const e=r.evaluation_timings?.[m.name];return [{name:m.name,train:m.train_seconds,validation:e?.validation,test:e?.test,inference:m.inference_seconds}];});
 const max=Math.max(1,...rows.map(([,v])=>v));
 return <Card><div className="flex flex-wrap gap-2 items-center"><CardTitle>Spark · как это считалось</CardTitle>{s?.mode&&<span className="rounded-md px-2 py-1 text-[10px] font-semibold bg-indigo-500/10 text-indigo-500">{s.mode}</span>}</div><div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-4">{vals.map(([name,value])=><div key={name} className="rounded-lg bg-slate-500/5 px-3 py-2"><p className="text-[10px] uppercase tracking-wide text-slate-500">{name}</p><p className="text-sm font-bold mt-0.5 font-mono break-words">{value==null?"—":String(value)}</p></div>)}</div>{rows.length>0?<div className="space-y-2 mt-5">{rows.map(([name,sec])=><div key={name} className="grid grid-cols-[minmax(0,1.3fr)_minmax(30px,1fr)_auto] items-center gap-3 text-xs"><span className="text-slate-500 break-words">{name}</span><div className="h-2 rounded-full bg-slate-500/10 overflow-hidden"><div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500" style={{width:`${Math.max(1,sec/max*100)}%`}}/></div><span className="text-right font-mono">{formatStageTime(sec)}</span></div>)}</div>:<p className="mt-4 text-xs text-slate-500">Старый отчёт не содержит подробного времени этапов. Выполните обновлённый notebook.</p>}
 <div className="overflow-x-auto mt-5"><table className="text-xs w-full"><thead><tr className="text-slate-500 text-right"><th className="text-left py-2">Модель</th><th className="px-2">Train</th><th className="px-2">Validation</th><th className="px-2">Test</th><th className="px-2">Inference test</th></tr></thead><tbody>{modelRows.map(m=><tr key={m.name} className={`border-t border-border ${m.name===model.name?"bg-indigo-500/5":""}`}><td className="py-2 break-words">{m.name}</td>{[m.train,m.validation,m.test,m.inference].map((v,i)=><td key={i} className="px-2 py-2 font-mono text-right whitespace-nowrap">{formatStageTime(v)}</td>)}</tr>)}</tbody></table></div><p className="text-[11px] text-slate-500 mt-3">Времена — фактически измеренные этапы ноутбука. Test включает инференс, поэтому эти столбцы не суммируются. Подготовка данных и запись артефактов могут включать операции driver и дисковый I/O. {valid(selected?.test)?`Выбранная модель: ${formatStageTime(selected.test)} на оценку test.`:""}</p>{s?.app_id&&<p className="text-[11px] text-slate-500 mt-2 break-all">Application: {s.app_id} · Master: {s.master??"—"} · History Server :18080</p>}</Card>;
}
