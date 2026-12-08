export type ExplorerModel={name:string;threshold:number;file?:string;constant?:number;validation_hist:number[][]};
export type Airport={code:string;name:string;city:string;lat:number|null;lon:number|null};
export type FeatureScale={name:string;low:number;median:number;high:number;reference:number};
export type Manifest={version:1;task:"flight_delays"|"network_intrusion";directory:string;split:"test";count:number;columns:string[];data_file:"events.bin";data_dtype:"float32-le";score_dtype:"float64-le";bins:number;models:ExplorerModel[];order_sha256:string;year?:number;horizon_hours?:number;history_used?:boolean;airports?:Airport[];airlines?:{code:string;name:string}[];tails?:string[];families?:string[];feature_scales?:FeatureScale[];reference_label?:string};
export type Events={manifest:Manifest;rows:Float32Array};
export type Score=Float64Array|number;
export type Counts={tp:number;tn:number;fp:number;fn:number};
export const emptyCounts=():Counts=>({tp:0,tn:0,fp:0,fn:0});
export const scoreAt=(scores:Score,i:number)=>typeof scores==="number"?scores:scores[i];
export const outcome=(y:number,s:number,k:number,bins=1000):keyof Counts=>Math.floor(s*bins)>=k?(y===1?"tp":"fp"):(y===1?"fn":"tn");
export const fmt=(n:number)=>n.toLocaleString("ru-RU");
export const ratio=(n:number,d:number)=>d?n/d:null;
export const pct=(n:number|null,digits=1)=>n===null?"—":`${(n*100).toFixed(digits)}%`;
export const val=(n:number|null,digits=4)=>n===null?"—":n.toFixed(digits);
export function metrics(c:Counts){const {tp,tn,fp,fn}=c,n=tp+tn+fp+fn,den=Math.sqrt((tp+fp)*(tp+fn)*(tn+fp)*(tn+fn));return {n,precision:ratio(tp,tp+fp),recall:ratio(tp,tp+fn),specificity:ratio(tn,tn+fp),fpr:ratio(fp,tn+fp),accuracy:ratio(tp+tn,n),f1:ratio(2*tp,2*tp+fp+fn),mcc:den?(tp*tn-fp*fn)/den:null,prevalence:ratio(tp+fn,n)};}
export function costOptimum(model:ExplorerModel,fp:number,fn:number){const [neg,pos]=model.validation_hist;let f=0,t=0,best=Infinity,k=0;const p=pos.reduce((a,b)=>a+b,0);for(let i=neg.length-1;i>=0;i--){f+=neg[i];t+=pos[i];const cost=f*fp+(p-t)*fn;if(cost<=best){best=cost;k=i}}return k;}
export const COLOR:Record<string,string>={tp:"#34d399",tn:"#38bdf8",fp:"#f59e0b",fn:"#fb7185",positive:"#fb7185",negative:"#38bdf8"};
export type ColorMode="fact"|"pred"|"error"|"risk";
export function colorFor(y:number,s:number,k:number,mode:ColorMode,bins=1000){return mode==="error"?COLOR[outcome(y,s,k,bins)]:mode==="risk"?(s>=.8?"#fb7185":s>=.5?"#f59e0b":s>=.2?"#a78bfa":"#38bdf8"):COLOR[(mode==="fact"?y===1:Math.floor(s*bins)>=k)?"positive":"negative"];}
export function matchesOutcome(y:number,o:keyof Counts,filter:string){return filter==="all"||filter===o||(filter==="positive"&&y===1)||(filter==="negative"&&y===0)||(filter==="alerts"&&(o==="tp"||o==="fp"))||(filter==="errors"&&(o==="fp"||o==="fn"));}
export const FILTERS=[{value:"all",label:"Все объекты"},{value:"positive",label:"Фактический целевой класс"},{value:"negative",label:"Отрицательный класс"},{value:"alerts",label:"Предупреждения модели"},{value:"errors",label:"Все ошибки"},{value:"tp",label:"TP · верное предупреждение"},{value:"fp",label:"FP · ложная тревога"},{value:"fn",label:"FN · пропуск"},{value:"tn",label:"TN · верное отклонение"}];
export const fieldClass="w-full min-w-0 rounded-lg border border-border bg-surface px-2.5 py-2 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400";
export const buttonClass="rounded-lg border border-border px-3 py-2 text-xs font-medium hover:border-indigo-500/60 hover:bg-indigo-500/5 disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400";
export const panelClass="glass rounded-2xl p-4 min-w-0";
export function normalize(v:number,s:FeatureScale){if(s.high>s.low)return Math.max(0,Math.min(1,(v-s.low)/(s.high-s.low)));return v>s.high?1:v<s.low?0:.5;}
