"use client";
import { useMemo, useState } from "react";
import { Card, CardTitle } from "@/components/ui/Card";
import { StageBadge } from "./SparkTimings";
import { SELECT } from "./TaskVisualizations";
import type { Model, Report } from "./labTypes";

type Pair = { i:number; j:number; n:number; common:number; distance:number; hp:number; hr:number; hf:number };
type Basis = "actual" | "predicted";
type ColorMode = "category" | "f1" | "recall" | "distance";
type ErrorMode = "all" | "exact" | "error" | "root" | "branch" | "leaf";
type Node = { key:string; path:string[]; value:number; children:Node[] };
const PALETTE = ["#6366f1","#14b8a6","#f59e0b","#0ea5e9","#ec4899","#84cc16","#a855f7","#f97316"];
const fmt = (n:number) => n.toLocaleString("ru-RU");
const pct = (n:number|null) => n===null ? "—" : `${(n*100).toFixed(1)}%`;
const ratio = (a:number,b:number) => b ? a/b : null;
const keyOf = (p:string[]) => JSON.stringify(p);
const prefix = (a:string[], b:string[]) => b.every((v,i)=>a[i]===v);
const commonLength = (a:string[],b:string[]) => { let n=0; while(n<a.length && n<b.length && a[n]===b[n])n++; return n; };
const total = (p:Pair[]) => p.reduce((n,r)=>n+r.n,0);
const errorType = (p:Pair,paths:string[][]):Exclude<ErrorMode,"all"|"error"> => p.i===p.j ? "exact" : p.common===0 ? "root" : p.common < Math.min(paths[p.i].length,paths[p.j].length) && p.common < Math.max(paths[p.i].length,paths[p.j].length)-1 ? "branch" : "leaf";
const errorNames = {exact:"Точный путь",root:"Неверный корень",branch:"Расхождение внутри ветви",leaf:"Расхождение на конце пути"};

// The matrix is row=true, column=prediction, in report.classes order.
export function taxonomyPairs(classes:string[],cm:number[][]|undefined):Pair[]|null {
 if(!classes.length||new Set(classes).size!==classes.length||!cm||cm.length!==classes.length||!cm.every(r=>Array.isArray(r)&&r.length===classes.length&&r.every(v=>Number.isSafeInteger(v)&&v>=0)))return null;
 const paths=classes.map(c=>c.split(" > "));
 if(paths.some(p=>p.some(v=>!v.trim())))return null;
 const out:Pair[]=[];
 cm.forEach((row,i)=>row.forEach((n,j)=>{if(!n)return; const a=paths[i],b=paths[j],common=commonLength(a,b);out.push({i,j,n,common,distance:a.length+b.length-2*common,hp:common/b.length,hr:common/a.length,hf:2*common/(a.length+b.length)});}));
 return out;
}
function branchStats(pairs:Pair[],paths:string[][],p:string[]) {
 let actual=0,predicted=0,tp=0,distance=0;
 for(const r of pairs){const a=prefix(paths[r.i],p),b=prefix(paths[r.j],p);if(a){actual+=r.n;distance+=r.n*r.distance;}if(b)predicted+=r.n;if(a&&b)tp+=r.n;}
 return {actual,predicted,precision:ratio(tp,predicted),recall:ratio(tp,actual),f1:ratio(2*tp,actual+predicted),distance:ratio(distance,actual)};
}
function treeFor(pairs:Pair[],paths:string[][],basis:Basis,depth:number):Node[] {
 const roots:Node[]=[];
 for(const r of pairs){const p=paths[basis==="actual"?r.i:r.j].slice(0,depth);let level=roots;
  p.forEach((_,i)=>{const path=p.slice(0,i+1),key=keyOf(path);let node=level.find(n=>n.key===key);if(!node){node={key,path,value:0,children:[]};level.push(node);}node.value+=r.n;level=node.children;});}
 return roots;
}
function arc(start:number,end:number,inner:number,outer:number):string {
 // Avoid a degenerate SVG arc for the only category (full circle).
 const e=Math.min(end,start+Math.PI*2-0.00001), large=e-start>Math.PI?1:0;
 const xy=(r:number,a:number)=>`${200+r*Math.cos(a)},${200+r*Math.sin(a)}`;
 return `M${xy(outer,start)} A${outer},${outer} 0 ${large} 1 ${xy(outer,e)} L${xy(inner,e)} A${inner},${inner} 0 ${large} 0 ${xy(inner,start)} Z`;
}
function Sunburst({nodes,n,depth,roots,allPairs,paths,mode,active,onPick,maxDistance}:{nodes:Node[];n:number;depth:number;roots:string[];allPairs:Pair[];paths:string[][];mode:ColorMode;active:string;onPick:(p:string[])=>void;maxDistance:number}){
 const segments:{node:Node;start:number;end:number;level:number}[]=[];
 function visit(children:Node[],start:number,span:number,denom:number,level:number){let angle=start;for(const node of children){const width=denom?span*node.value/denom:0;if(width>0){segments.push({node,start:angle,end:angle+width,level});visit(node.children,angle,width,node.value,level+1);}angle+=width;}}
 visit(nodes,-Math.PI/2,2*Math.PI,n,0);
 const thickness=145/Math.max(1,depth);
 return <div>
 <svg viewBox="0 0 400 400" className="w-full max-w-[500px] mx-auto block" role="group" aria-label="Интерактивная круговая таксономия товаров">
 {segments.map(({node,start,end,level})=>{const s=branchStats(allPairs,paths,node.path),quality=mode==="f1"?s.f1:mode==="recall"?s.recall:s.distance===null?null:1-s.distance/Math.max(1,maxDistance);const c=mode==="category"?PALETTE[Math.max(0,roots.indexOf(node.path[0]))%PALETTE.length]:quality===null?"#94a3b8":`hsl(${Math.max(0,Math.min(1,quality))*125} 66% 45%)`;const ri=43+level*thickness,ro=ri+thickness-1.6;const a=(start+end)/2;const selected=active===node.key;const show=end-start>0.38&&thickness>22;const label=node.path[node.path.length-1];const tooltip=`${node.path.join(" → ")}\nТоваров (фильтр): ${fmt(node.value)}\nPrecision ветви: ${pct(s.precision)} · Recall: ${pct(s.recall)} · F1: ${pct(s.f1)}\nСреднее расстояние (факт): ${s.distance===null?"—":s.distance.toFixed(2)}`;
 return <g key={node.key}><path d={arc(start,end,ri,ro)} fill={c} fillOpacity={mode==="category"?Math.max(.5,1-level*.1):.9} stroke={selected?"currentColor":"rgba(148,163,184,.35)"} strokeWidth={selected?2:0.6} role="button" tabIndex={0} aria-label={tooltip} className="cursor-pointer outline-offset-2 hover:opacity-75" onClick={()=>onPick(node.path)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onPick(node.path);}}}><title>{tooltip}</title></path>{show&&<text x={200+(ri+ro)/2*Math.cos(a)} y={200+(ri+ro)/2*Math.sin(a)} textAnchor="middle" dominantBaseline="middle" fill="white" fontSize="9" fontWeight="600" pointerEvents="none">{label.length>13?`${label.slice(0,11)}…`:label}</text>}</g>})}
 <text x="200" y="197" textAnchor="middle" fill="currentColor" fontSize="16" fontWeight="700">{fmt(n)}</text><text x="200" y="214" textAnchor="middle" fill="currentColor" opacity=".65" fontSize="10">товаров</text>
 </svg>
 <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">{mode==="category"?roots.map((r,i)=><span key={r} className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{background:PALETTE[i%PALETTE.length]}}/>{r}</span>):<><span className="text-rose-500">● {mode==="distance"?"Большое расстояние":"Низкое качество"}</span><span className="text-emerald-500">● {mode==="distance"?"Малое расстояние":"Высокое качество"}</span><span>● Серый — нет наблюдений</span></>}</div>
 <p className="mt-2 text-[11px] text-slate-500">Размер сектора — число товаров после фильтров. Цвет качества — метрика ветви по всему test до фильтрации; F1 и Recall проверяют принадлежность к ветви, а не точность конечного пути. Нажмите сектор для выбора ветви.</p>
 </div>;
}
function Stat({name,value}:{name:string;value:string}){return <div className="min-w-0 rounded-xl border border-border bg-slate-500/5 p-3"><p className="text-[10px] uppercase tracking-wide text-slate-500">{name}</p><p className="mt-1 text-lg font-bold font-mono break-words">{value}</p></div>}
function PathTree({pair,paths}:{pair:Pair;paths:string[][]}){
 const a=paths[pair.i],b=paths[pair.j],shared=a.slice(0,pair.common);
 const node=(name:string,k:string,tone:string)=><div key={k} className={`min-w-0 rounded-lg border px-3 py-2 text-xs font-medium text-center break-words ${tone}`}>{name}</div>;
 const chain=(p:string[],tone:string)=>p.length?p.map((v,i)=><div key={i}><div className="mx-auto h-3 w-px bg-current opacity-35"/>{node(v,String(i),tone)}</div>):<div className="text-center text-xs text-slate-500 mt-3">Конец пути</div>;
 return <div className="mt-3"><div className="mx-auto max-w-[85%]">{node("Каталог", "root","border-border bg-slate-500/5")}{chain(shared,"border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400")}</div>{pair.i===pair.j?<p className="text-center text-emerald-500 text-xs mt-3">Полное совпадение пути</p>:<div className="grid grid-cols-2 gap-3 mt-2"><div className="min-w-0"><p className="text-center text-[11px] text-indigo-500 font-semibold">Факт</p>{chain(a.slice(pair.common),"border-indigo-500/40 bg-indigo-500/10")}</div><div className="min-w-0"><p className="text-center text-[11px] text-amber-500 font-semibold">Прогноз</p>{chain(b.slice(pair.common),"border-amber-500/40 bg-amber-500/10")}</div></div>}</div>;
}
export function ProductTaxonomyExplorer({report,model,onSelectModel}:{report:Report;model:Model;onSelectModel:(m:Model)=>void}){
 const paths=useMemo(()=>report.classes.map(c=>c.split(" > ")),[report.classes]);
 const allPairs=useMemo(()=>taxonomyPairs(report.classes,model.test.confusion_matrix),[report.classes,model.test.confusion_matrix]);
 const maxDepth=Math.max(1,...paths.map(p=>p.length)),maxDistance=2*maxDepth;
 const roots=useMemo(()=>[...new Set(paths.map(p=>p[0]))],[paths]);
 const [basis,setBasis]=useState<Basis>("actual"),[root,setRoot]=useState(""),[branch,setBranch]=useState(""),[leaf,setLeaf]=useState(""),[error,setError]=useState<ErrorMode>("all"),[color,setColor]=useState<ColorMode>("category"),[depth,setDepth]=useState(maxDepth),[tolerance,setTolerance]=useState(2),[selected,setSelected]=useState("");
 const displayDepth=Math.min(depth,maxDepth),limit=Math.min(tolerance,maxDistance);
 const branchOptions=paths.filter(p=>!root||p[0]===root).flatMap(p=>Array.from({length:Math.max(0,p.length-2)},(_,i)=>keyOf(p.slice(0,i+2)))).filter((v,i,a)=>a.indexOf(v)===i);
 const leafOptions=paths.map((p,i)=>({p,i})).filter(({p})=>(!root||p[0]===root)&&(!branch||prefix(p,JSON.parse(branch) as string[])));
 const filtered=useMemo(()=>(allPairs??[]).filter(p=>{const i=basis==="actual"?p.i:p.j,path=paths[i];return (!root||path[0]===root)&&(!branch||prefix(path,JSON.parse(branch) as string[]))&&(!leaf||keyOf(path)===leaf)&&(error==="all"||(error==="error"?p.i!==p.j:errorType(p,paths)===error));}),[allPairs,paths,basis,root,branch,leaf,error]);
 const sorted=useMemo(()=>[...filtered].sort((a,b)=>b.n-a.n||a.i-b.i||a.j-b.j),[filtered]);
 const n=total(filtered),whole=total(allPairs??[]),nodes=useMemo(()=>treeFor(filtered,paths,basis,displayDepth),[filtered,paths,basis,displayDepth]);
 const pair=sorted.find(p=>`${p.i}:${p.j}`===selected)??sorted[0];
 const weighted=(f:(p:Pair)=>number)=>ratio(filtered.reduce((s,p)=>s+p.n*f(p),0),n);
 const chooseNode=(p:string[])=>{const hasChildren=paths.some(q=>q.length>p.length&&prefix(q,p));setRoot(p[0]);const b=hasChildren?p:p.slice(0,-1);setBranch(b.length>=2?keyOf(b):"");setLeaf(!hasChildren&&paths.some(q=>keyOf(q)===keyOf(p))?keyOf(p):"");setSelected("");};
 const reset=()=>{setRoot("");setBranch("");setLeaf("");setError("all");setSelected("");};
 // The report's scored count must agree with the matrix; never display fake rows.
 const expected=model.test.metrics.n_scored??report.split_sizes?.test;
 if(!allPairs||!whole||(typeof expected==="number"&&whole!==expected))return <Card><CardTitle>Product Taxonomy Explorer</CardTitle><p className="text-sm text-slate-500 mt-3">Недоступна согласованная матрица ошибок test для выбранной модели. Для Explorer необходим полный отчёт Amazon Taxonomy (lab.json).</p></Card>;
 return <section className="space-y-4" aria-label="Product Taxonomy Explorer"><Card><div className="flex flex-wrap justify-between items-start gap-3"><div><CardTitle>Product Taxonomy Explorer</CardTitle><h2 className="text-xl font-bold mt-2">Исследователь товарной иерархии</h2><p className="text-xs text-slate-500 mt-2">{fmt(whole)} реальных товаров test · {report.classes.length} конечных путей · данные полной матрицы ошибок</p><StageBadge kind="test"/></div><div className="text-right"><p className="text-xs text-slate-500">Товаров после фильтров</p><p className="text-2xl font-mono font-bold text-indigo-500">{fmt(n)}</p></div></div>
 <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
 <label className="text-xs space-y-1 min-w-0"><span className="block text-slate-500">Модель</span><select className={`${SELECT} w-full`} value={model.name} onChange={e=>{const m=report.models.find(m=>m.name===e.target.value);if(m)onSelectModel(m);}}>{report.models.map(m=><option key={m.name}>{m.name}</option>)}</select></label>
 <label className="text-xs space-y-1 min-w-0"><span className="block text-slate-500">Размер сектора и фильтр</span><select className={`${SELECT} w-full`} value={basis} onChange={e=>{setBasis(e.target.value as Basis);setSelected("");}}><option value="actual">Фактические категории</option><option value="predicted">Предсказанные категории</option></select></label>
 <label className="text-xs space-y-1 min-w-0"><span className="block text-slate-500">Корневая категория</span><select className={`${SELECT} w-full`} value={root} onChange={e=>{setRoot(e.target.value);setBranch("");setLeaf("");setSelected("");}}><option value="">Все корни</option>{roots.map(r=><option key={r}>{r}</option>)}</select></label>
 <label className="text-xs space-y-1 min-w-0"><span className="block text-slate-500">Подкатегория</span><select className={`${SELECT} w-full`} value={branch} onChange={e=>{setBranch(e.target.value);setLeaf("");setSelected("");}}><option value="">Все ветви</option>{branchOptions.map(k=><option key={k} value={k}>{(JSON.parse(k) as string[]).join(" → ")}</option>)}</select></label>
 <label className="text-xs space-y-1 min-w-0"><span className="block text-slate-500">Конечная категория</span><select className={`${SELECT} w-full`} value={leaf} onChange={e=>{setLeaf(e.target.value);setSelected("");}}><option value="">Все пути</option>{leafOptions.map(({p,i})=><option key={i} value={keyOf(p)}>{p.join(" → ")}</option>)}</select></label>
 <label className="text-xs space-y-1"><span className="block text-slate-500">Ошибки классификации</span><select className={`${SELECT} w-full`} value={error} onChange={e=>{setError(e.target.value as ErrorMode);setSelected("");}}><option value="all">Все товары</option><option value="exact">Точный полный путь</option><option value="error">Любая ошибка</option><option value="root">Неверный корень</option><option value="branch">Расхождение внутри ветви</option><option value="leaf">Расхождение на конце пути</option></select></label>
 <label className="text-xs space-y-1"><span className="block text-slate-500">Окраска Sunburst</span><select className={`${SELECT} w-full`} value={color} onChange={e=>setColor(e.target.value as ColorMode)}><option value="category">Категория</option><option value="f1">F1 ветви</option><option value="recall">Recall ветви</option><option value="distance">Среднее Tree Distance</option></select></label>
 <label className="text-xs space-y-1"><span className="block text-slate-500">Глубина Sunburst</span><select className={`${SELECT} w-full`} value={displayDepth} onChange={e=>setDepth(Number(e.target.value))}>{Array.from({length:maxDepth},(_,i)=><option key={i} value={i+1}>{i+1===maxDepth?`Все уровни (${i+1})`:`${i+1} уров.`}</option>)}</select></label>
 </div><button type="button" onClick={reset} className="mt-3 rounded-lg border border-border px-3 py-2 text-xs hover:bg-slate-500/10">Сбросить фильтры</button>
 <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 mt-4"><Stat name="Hierarchical F1" value={pct(weighted(p=>p.hf))}/><Stat name="Hierarchical Precision" value={pct(weighted(p=>p.hp))}/><Stat name="Hierarchical Recall" value={pct(weighted(p=>p.hr))}/><Stat name="Exact path" value={pct(weighted(p=>Number(p.i===p.j)))}/><Stat name="Level 1 Accuracy" value={pct(weighted(p=>Number(p.common>=1)))}/><Stat name="Level 2 Accuracy" value={pct(weighted(p=>Number(p.common>=2)))}/><Stat name="Mean Tree Distance" value={weighted(p=>p.distance)?.toFixed(2)??"—"}/><Stat name="Доля test" value={pct(ratio(n,whole))}/></div>
 <div className="mt-4"><div className="flex justify-between gap-2 text-xs"><label htmlFor="amazon-distance">Допустимое расстояние ошибки</label><b className="font-mono">≤ {limit}</b></div><input id="amazon-distance" type="range" min={0} max={maxDistance} step={1} value={limit} onChange={e=>setTolerance(Number(e.target.value))} className="w-full accent-indigo-500 mt-2"/><p className="text-xs text-slate-500 mt-1">В пределах допуска: <b className="text-emerald-500">{pct(weighted(p=>Number(p.distance<=limit)))}</b> · {fmt(total(filtered.filter(p=>p.distance<=limit)))} из {fmt(n)}. Допуск меняет только эту долю, не фильтры и не опубликованные test-метрики.</p></div>
 </Card><div className="grid grid-cols-1 xl:grid-cols-2 gap-5 [&>*]:min-w-0"><Card><CardTitle>Круговая таксономия · Sunburst</CardTitle>{n?<Sunburst nodes={nodes} n={n} depth={displayDepth} roots={roots} allPairs={allPairs} paths={paths} mode={color} active={leaf||branch||(root?keyOf([root]):"")} onPick={chooseNode} maxDistance={maxDistance}/>:<p className="text-sm text-slate-500 py-8">Нет товаров с таким сочетанием фильтров.</p>}</Card><Card><CardTitle>Фактический и предсказанный путь</CardTitle>{pair?<><label className="block text-xs text-slate-500 mt-3">Пара путей (по убыванию числа товаров)<select className={`${SELECT} w-full mt-1`} value={`${pair.i}:${pair.j}`} onChange={e=>setSelected(e.target.value)}>{sorted.map(p=><option key={`${p.i}:${p.j}`} value={`${p.i}:${p.j}`}>{fmt(p.n)} · {report.classes[p.i]} → {report.classes[p.j]}</option>)}</select></label><div className="grid grid-cols-2 gap-2 mt-3"><Stat name="Товаров с этой парой" value={fmt(pair.n)}/><Stat name="Тип результата" value={errorNames[errorType(pair,paths)]}/><Stat name="Общих уровней" value={`${pair.common} из ${paths[pair.i].length} (факт)`}/><Stat name="Tree Distance" value={String(pair.distance)}/></div><PathTree pair={pair} paths={paths}/><div className="flex flex-wrap gap-3 text-xs mt-3"><span className="text-emerald-500">● Общий префикс</span><span className="text-indigo-500">● Факт</span><span className="text-amber-500">● Прогноз</span></div><p className="text-xs text-slate-500 mt-3">Hierarchical F1 пары: {pair.hf.toFixed(3)} · Precision: {pair.hp.toFixed(3)} · Recall: {pair.hr.toFixed(3)}. Расстояние = длина факта + длина прогноза − 2 × общий префикс.</p><p className="text-xs text-slate-500 mt-2">Это реальные агрегированные пары путей. Названия и описания отдельных товаров в текущем lab.json не сохранены.</p></>:<p className="text-sm text-slate-500 py-8">Нет пар путей для выбранных фильтров.</p>}</Card></div></section>;
}
