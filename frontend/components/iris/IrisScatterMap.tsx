"use client";
import { Card, CardTitle } from "@/components/ui/Card";
import { EChart } from "@/components/classification/charts/EChart";
import { base, axis } from "@/components/classification/charts/options";
import { Disclosure } from "@/components/classification/Disclosure";
import { useState } from "react";
import { IrisPoint } from "@/lib/data/iris";

const FEATURES = ["sepalLength", "sepalWidth", "petalLength", "petalWidth"] as const;
type Feature = typeof FEATURES[number];

// FIX: теперь тип current — полный набор признаков, а не { x, y }.
// Экспортируем его, чтобы можно было использовать при вызове компонента.
export type IrisCurrentValues = Record<Feature, number>;

const COLORS: Record<string, string> = {
  setosa: "#10b981",
  versicolor: "#6366f1",
  virginica: "#f43f5e",
};

const LABELS: Record<Feature, string> = {
  sepalLength: "Длина чашелистика",
  sepalWidth: "Ширина чашелистика",
  petalLength: "Длина лепестка",
  petalWidth: "Ширина лепестка",
};

export function IrisScatterMap({
  data,
  current,
}: {
  data: IrisPoint[];
  current?: IrisCurrentValues;
}) {
  const [xAxis, setXAxis] = useState<Feature>("petalLength");
  const [yAxis, setYAxis] = useState<Feature>("petalWidth");

  const selectClass =
    "bg-slate-500/10 rounded-lg px-2 py-1 text-slate-700 dark:text-slate-200 " +
    "border border-border outline-none cursor-pointer " +
    "[color-scheme:light] dark:[color-scheme:dark]";

  const optionClass =
    "bg-white text-slate-900 dark:bg-slate-800 dark:text-slate-100";

  return (
    <Card>
      <div className="flex items-center justify-between flex-wrap gap-3">
        <CardTitle>Карта поля ирисов</CardTitle>
        <div className="flex gap-2 text-xs">
          <select
            value={xAxis}
            onChange={(e) => setXAxis(e.target.value as Feature)}
            className={selectClass}
          >
            {FEATURES.map((f) => (
              <option key={f} value={f} className={optionClass}>
                {LABELS[f]}
              </option>
            ))}
          </select>
          <select
            value={yAxis}
            onChange={(e) => setYAxis(e.target.value as Feature)}
            className={selectClass}
          >
            {FEATURES.map((f) => (
              <option key={f} value={f} className={optionClass}>
                {LABELS[f]}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="mt-3"><Disclosure title="Карта образцов" description="Факт, ошибки и текущая точка" render={()=> <EChart label="Карта ирисов" height={350} option={{...base,
        xAxis:{...axis,type:"value",name:LABELS[xAxis],nameLocation:"middle",nameGap:24,scale:true},
        yAxis:{...axis,type:"value",name:LABELS[yAxis],scale:true},
        tooltip:{trigger:"item",confine:true,renderMode:"richText"},legend:{show:false},
        series:[...Object.entries(COLORS).map(([cls,color])=>({name:cls,type:"scatter" as const,symbolSize:9,itemStyle:{color,opacity:.85},data:data.filter(p=>p.actual===cls).map(p=>({value:[p[xAxis],p[yAxis]],itemStyle:{borderColor:p.actual===p.predicted?color:"#fff",borderWidth:p.actual===p.predicted?0:2}}))})),...(current?[{name:"Текущий образец",type:"scatter" as const,symbolSize:17,itemStyle:{color:"#fbbf24",borderColor:"#fff",borderWidth:2},data:[[current[xAxis],current[yAxis]]],z:5}]:[])]
      }}/>} /></div>
      <div className="flex gap-4 mt-2 text-xs">
        {Object.entries(COLORS).map(([cls, color]) => (
          <div key={cls} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} /> {cls}
          </div>
        ))}
        <div className="flex items-center gap-1.5 ml-auto">
          <span className="h-2.5 w-2.5 rounded-full border-2 border-amber-400" /> текущий образец
        </div>
      </div>
    </Card>
  );
}
