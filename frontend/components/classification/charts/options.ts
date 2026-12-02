import type { EChartsOption } from "echarts";
export const palette=["#6366f1","#10b981","#f59e0b","#f43f5e","#0ea5e9","#a855f7","#14b8a6","#64748b"];
export const format=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)?(Math.abs(v)>=1000?v.toLocaleString("ru-RU",{maximumFractionDigits:2}):Number(v.toPrecision(5)).toString()):v==null?"—":String(v);
export const base: EChartsOption={color:palette,animation:false,backgroundColor:"transparent",textStyle:{fontFamily:"Inter, system-ui, sans-serif",fontSize:11},aria:{enabled:true},tooltip:{trigger:"axis",confine:true,renderMode:"richText",axisPointer:{type:"cross"}},legend:{type:"scroll",bottom:2,left:"center",textStyle:{fontSize:10}},grid:{left:12,right:18,top:25,bottom:45,containLabel:true}};
export const axis={axisLabel:{fontSize:10,hideOverlap:true},axisLine:{lineStyle:{color:"#64748b",opacity:.4}},splitLine:{lineStyle:{type:"dashed" as const,opacity:.18}}};
