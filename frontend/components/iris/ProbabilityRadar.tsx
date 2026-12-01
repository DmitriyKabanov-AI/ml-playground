"use client";
import { Card, CardTitle } from "@/components/ui/Card";
import { EChart } from "@/components/classification/charts/EChart";
import { LazyPlot } from "@/components/classification/charts/LazyPlot";
import { base } from "@/components/classification/charts/options";

export function ProbabilityRadar({ probs }: { probs: Record<string, number> }) {
  return <Card>
    <CardTitle>Вероятности классов</CardTitle>
    <LazyPlot height={240} render={()=> <EChart label="Вероятности классов" height={240} option={{...base,
      legend:{show:false},tooltip:{trigger:"item",confine:true,renderMode:"richText"},
      radar:{indicator:Object.keys(probs).map(name=>({name,max:100})),radius:"65%",splitLine:{lineStyle:{opacity:.15}},splitArea:{show:false}},
      series:[{type:"radar",data:[{name:"Вероятность, %",value:Object.values(probs).map(p=>+(p*100).toFixed(1))}],symbolSize:5,lineStyle:{color:"#6366f1",width:2},areaStyle:{color:"#6366f1",opacity:.4}}]
    }}/>}/>
  </Card>;
}
