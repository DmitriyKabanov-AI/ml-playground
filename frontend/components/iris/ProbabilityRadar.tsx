"use client";
import { Card, CardTitle } from "@/components/ui/Card";
import { Disclosure } from "@/components/classification/Disclosure";
import { EChart } from "@/components/classification/charts/EChart";
import { base } from "@/components/classification/charts/options";
export function ProbabilityRadar({probs}:{probs:Record<string,number>}){
 return <Disclosure title="Вероятности классов" description="Radar · демонстрационный симулятор" render={()=> <Card><CardTitle>Вероятности, %</CardTitle><EChart label="Вероятности классов Iris" height={290} option={{...base,legend:{show:false},tooltip:{trigger:"item",confine:true,renderMode:"richText"},radar:{indicator:Object.keys(probs).map(name=>({name,max:100})),radius:"65%",splitLine:{lineStyle:{opacity:.25}},splitArea:{show:false}},series:[{type:"radar",data:[{name:"Вероятность, %",value:Object.values(probs).map(p=>p*100)}],symbolSize:6,lineStyle:{color:"#6366f1",width:2},areaStyle:{color:"#6366f1",opacity:.22}}]}}/></Card>}/>;
}
