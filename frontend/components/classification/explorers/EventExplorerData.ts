"use client";
import {useEffect,useState} from "react";

import type {Manifest,Events,ExplorerModel,Score} from "./EventExplorerMath";
export * from "./EventExplorerMath";
function validManifest(input:unknown,task:Manifest["task"],expected:number):Manifest{
 const m=input as Manifest;
 if(!m||m.version!==1||m.task!==task||m.split!=="test"||!/^explorer_[a-f0-9]{32}$/.test(m.directory)||m.count!==expected||!Number.isSafeInteger(m.count)||m.count<1||m.count>20000000||m.data_file!=="events.bin"||m.data_dtype!=="float32-le"||m.score_dtype!=="float64-le"||m.bins!==1000||!Array.isArray(m.columns)||m.columns.length<3||m.columns.length>128||new Set(m.columns).size!==m.columns.length||!m.columns.includes("label")||!Array.isArray(m.models)||!m.models.length||!/^([a-f0-9]{64})$/.test(m.order_sha256))throw Error("Несовместимый манифест Explorer");
 if(new Set(m.models.map(x=>x.name)).size!==m.models.length||!m.models.every(x=>typeof x.name==="string"&&Number.isFinite(x.threshold)&&x.threshold>=0&&x.threshold<=1&&((x.constant===0||x.constant===1)||typeof x.file==="string"&&/^scores-\d+\.bin$/.test(x.file))&&Array.isArray(x.validation_hist)&&x.validation_hist.length===2&&x.validation_hist.every(h=>Array.isArray(h)&&h.length===m.bins+1&&h.every(v=>Number.isSafeInteger(v)&&v>=0))))throw Error("Некорректные модели Explorer");
 if(task==="flight_delays"){
 const required=["date","departure","arrival_hhmm","duration","distance","arrival_delay","departure_delay","origin","destination","airline","tail","prev_known","prev_slack","prev_overrun","label"];
 if(required.join()!==m.columns.join()||!m.airports?.length||!m.airlines?.length||!Array.isArray(m.tails)||!m.airports.every(a=>typeof a.code==="string"&&((a.lat===null&&a.lon===null)||(Number.isFinite(a.lat)&&Number.isFinite(a.lon)&&Math.abs(a.lat!)<=90&&Math.abs(a.lon!)<=180))))throw Error("Некорректный справочник рейсов");
 }else if(!m.families?.length||!m.feature_scales||m.feature_scales.length<3||m.columns.join()!==["label","family",...m.feature_scales.map(f=>f.name)].join()||!m.feature_scales.every(s=>[s.low,s.median,s.high,s.reference].every(Number.isFinite)&&s.low<=s.median&&s.median<=s.high))throw Error("Некорректные признаки трафика");
 return m;
}
function base(m:Manifest){return `/artifacts/classification/${m.task}/${m.directory}/`;}
async function binary(url:string,bytes:number,signal:AbortSignal){const r=await fetch(url,{signal,cache:"force-cache"});if(!r.ok)throw Error(`HTTP ${r.status}: ${url.split("/").pop()}`);const b=await r.arrayBuffer();if(b.byteLength!==bytes)throw Error(`Размер бинарного файла ${b.byteLength}, ожидалось ${bytes}`);return b;}
// All supported browsers on the target project are little-endian; decode explicitly on other hosts.
const little=new Uint8Array(new Uint16Array([1]).buffer)[0]===1;
function floats(b:ArrayBuffer):Float32Array{if(little)return new Float32Array(b);const a=new Float32Array(b.byteLength/4),v=new DataView(b);for(let i=0;i<a.length;i++)a[i]=v.getFloat32(i*4,true);return a;}
function doubles(b:ArrayBuffer):Float64Array{if(little)return new Float64Array(b);const a=new Float64Array(b.byteLength/8),v=new DataView(b);for(let i=0;i<a.length;i++)a[i]=v.getFloat64(i*8,true);return a;}
export function parseManifest(input:unknown,task:Manifest["task"],expected:number){try{return {manifest:validManifest(input,task,expected),error:""};}catch(e){return {manifest:null,error:input?String(e):"Индивидуальный экспорт отсутствует. Выполните обновлённый notebook до конца."};}}
export function useEvents(m:Manifest,enabled:boolean){const [data,setData]=useState<Events|null>(null),[error,setError]=useState(""),[retry,setRetry]=useState(0);useEffect(()=>{setData(null);setError("");if(!enabled)return;const ac=new AbortController();binary(base(m)+m.data_file,m.count*m.columns.length*4,ac.signal).then(b=>{if(!ac.signal.aborted)setData({manifest:m,rows:floats(b)})}).catch(e=>{if(!ac.signal.aborted)setError(String(e))});return()=>ac.abort()},[m,enabled,retry]);return {data,error,retry:()=>setRetry(x=>x+1)};}
export function useScores(m:Manifest,model:ExplorerModel,enabled:boolean){const [state,setState]=useState<{name:string;score:Score}|null>(null),[error,setError]=useState(""),[retry,setRetry]=useState(0);useEffect(()=>{setState(null);setError("");if(!enabled)return;const ac=new AbortController();if(model.constant!==undefined){setState({name:model.name,score:model.constant});return}binary(base(m)+model.file,m.count*8,ac.signal).then(b=>{if(!ac.signal.aborted)setState({name:model.name,score:doubles(b)})}).catch(e=>{if(!ac.signal.aborted)setError(String(e))});return()=>ac.abort()},[m,model,enabled,retry]);return {scores:state?.name===model.name?state.score:null,error,retry:()=>setRetry(x=>x+1)};}
