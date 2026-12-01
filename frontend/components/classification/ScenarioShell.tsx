"use client";
import type { ReactNode } from "react";
import { GraphScope } from "./charts/GraphScope";
import { ScenarioLabProvider, useScenarioLab, findLabModel } from "./ScenarioLabContext";
import { LabDashboard } from "./LabDashboard";
function ScenarioContent({task,heading,children}:{task:string;heading:string;children?:ReactNode}){
 const lab=useScenarioLab();
 if(!children||lab?.chosen)return <LabDashboard task={task} heading={heading} initialModel={lab?.chosen??undefined} showBack={!!children}/>;
 return <>{children}</>;
}
export function ScenarioShell({task,heading,children}:{task:string;heading:string;children?:ReactNode}){
 return <GraphScope><ScenarioLabProvider task={task}><ScenarioContent task={task} heading={heading}>{children}</ScenarioContent></ScenarioLabProvider></GraphScope>;
}
export function OriginalExtraGraphs({task,heading,name}:{task:string;heading:string;name:string}){
 const lab=useScenarioLab();
 // A separate report (lab.json) must never be treated as the original run.
 const matched=findLabModel(lab?.report,name);
 if(!lab?.report)return null;
 const selected=matched?.name??lab.report.best_model??lab.report.models[0]?.name;
 return <section className="space-y-5 pt-4 border-t border-border"><h2 className="text-xl font-bold">Дополнительные графики и диагностика</h2><p className="text-xs text-slate-500">Отдельный эксперимент lab.json: {selected}. {matched?"Соответствующая модель; параметры и выборка могут отличаться от исходного отчёта.":"В исходном и расширенном отчётах нет одноимённой модели. Показан лучший расширенный эксперимент."}</p><LabDashboard key={selected} task={task} heading={heading} initialModel={selected} embedded/></section>;
}
