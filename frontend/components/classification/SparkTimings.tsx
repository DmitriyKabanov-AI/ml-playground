"use client";
import { createContext, useContext, type ReactNode } from "react";
import { SparkRunCard, type SparkRunData } from "./original/reportUi";
import type { Model, Report } from "./labTypes";

type SparkMeta = { n_rows_raw?:number; n_rows_used?:number; ui?:SparkRunData["ui"]; mode?:string; spark_version?:string; master?:string; app_id?:string; cores?:number; executor_cores?:number; executor_memory?:string; driver_memory?:string; default_parallelism?:number; shuffle_partitions?:number; data_fraction?:number; shared_dir?:string };
type TimedReport=Report&{n_rows_raw?:number;n_rows_used?:number;data_fraction?:number;spark_info?:SparkMeta;stage_timings?:Record<string,number>;timings?:Record<string,number>;evaluation_timings?:Record<string,{validation?:number;test?:number}>;scientific_explorer?:{timings?:{fit:number;project:number;export:number}}};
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
// Adapt lab.json to the same SparkRunCard used by Flight Delays, Intrusion and Accidents.
// A multi-label split_count is a count of labels, not of articles.
export function sparkRunData(report: Report): { spark: SparkRunData; rowLabels: { raw: string; used: string }; note: string } {
 const r=report as TimedReport,s=r.spark_info;
 const stageEntries=Object.entries(r.stage_timings??{}).filter(([,v])=>valid(v));
 const legacyEntries=Object.entries(r.timings??{}).filter(([,v])=>valid(v));
 const timings:Record<string,number>=Object.fromEntries(stageEntries.length?stageEntries:legacyEntries);
 // Legacy model timers may already include both training and scoring. Do not sum them twice.
 if(stageEntries.length||!legacyEntries.length){
  for(const m of r.models){
   const trainingKey=`Обучение · ${m.name}`;
   const fuzzy=/fuzzy|неч[её]тк/i.test(m.name);
   // HIGGS measures both aggregate training stages and estimator training separately.
   const covered=r.task==="higgs_fuzzy"&&(fuzzy?valid(timings["Правила fuzzy"]):valid(timings["Обучение LR и RF"]));
   if(!covered&&!valid(timings[trainingKey])&&valid(m.train_seconds))timings[trainingKey]=m.train_seconds;
   const e=r.evaluation_timings?.[m.name];
   if(valid(e?.validation))timings[`Оценка validation · ${m.name}`]=e.validation;
   if(valid(e?.test))timings[`Оценка test · ${m.name}`]=e.test;
   // Inference time is part of test evaluation and is not added again.
  }
 }
 const explicitUsed=s?.n_rows_used??r.n_rows_used;
 const sizes=["train","validation","test"].map(split=>{
  const n=r.split_sizes?.[split];
  if(valid(n))return n;
  const counts=r.split_counts?.[split];
  return r.kind!=="multilabel"&&counts?.length&&counts.every(valid)?counts.reduce((sum,v)=>sum+v,0):undefined;
 });
 const used=valid(explicitUsed)?explicitUsed:sizes.every(valid)?sizes.reduce<number>((sum,n)=>sum+(n??0),0):undefined;
 const raw=s?.n_rows_raw??r.n_rows_raw;
 return {
  spark:{mode:s?.mode,spark_version:s?.spark_version,n_rows_raw:valid(raw)?raw:undefined,n_rows_used:used,
   cores:s?.cores??s?.executor_cores,executor_memory:s?.executor_memory,default_parallelism:s?.default_parallelism,
   shuffle_partitions:s?.shuffle_partitions,data_fraction:s?.data_fraction??r.data_fraction,shared_dir:s?.shared_dir,ui:s?.ui,timings},
  rowLabels:{raw:r.task==="higgs_fuzzy"?"Строк в CSV":"Строк в источнике",used:valid(explicitUsed)?"После очистки":"В выборках"},
  note:"Время измеренных этапов ноутбука (Spark, driver, I/O); инференс входит в оценку test. «—» — данные не записаны в отчёте.",
 };
}

export function SparkTimingCard({report}:{report:Report;model:Model}){
 return <SparkRunCard {...sparkRunData(report)}/>;
}
