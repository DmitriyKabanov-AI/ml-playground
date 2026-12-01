"use client";
import { lazy, Suspense } from "react";
import { Card } from "@/components/ui/Card";
import { Disclosure } from "./Disclosure";
const Flights=lazy(()=>import("@/components/flights/FlightDelaysPage"));
const Iris=lazy(()=>import("./original/IrisOverview"));
const Intrusion=lazy(()=>import("@/components/intrusion/IntrusionPage"));
const Accidents=lazy(()=>import("@/components/accidents/AccidentsPage"));
const scenarios={flight_delays:{View:Flights,text:"Стоимость ошибок, EDA рейсов, сравнение AP/Brier, Spark"},iris:{View:Iris,text:"Демонстрационный live-симулятор, исходные данные и признаки"},network_intrusion:{View:Intrusion,text:"Тревоги, семейства атак, распределение, Spark"},accident_severity:{View:Accidents,text:"Карта ДТП, тяжесть классов, динамика, Spark"}};
export function ScenarioDetails({task,initiallyOpen=false}:{task:string;initiallyOpen?:boolean}){
 const entry=scenarios[task as keyof typeof scenarios];if(!entry)return null;const View=entry.View;
 return <Disclosure title="Детали исходного сценария" description={entry.text} initiallyOpen={initiallyOpen} render={()=> <><p className="text-xs text-slate-500 px-1">Здесь сохранён исходный специализированный отчёт (report.json). Выбор модели и порога в этом блоке независим от расширенного отчёта lab.json; симулятор Iris — демонстрационный.</p><Suspense fallback={<Card><p className="text-xs text-slate-500">Загрузка исходного отчёта…</p></Card>}><View/></Suspense></>}/>;
}
