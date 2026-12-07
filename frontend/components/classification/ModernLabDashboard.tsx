"use client";
import { useId, useState } from "react";
import { HiggsCollisionLaboratory } from "./HiggsCollisionLaboratory";
import { ProductTaxonomyExplorer } from "./ProductTaxonomyExplorer";
import { RatingSpectrumExplorer } from "./RatingSpectrumExplorer";
import { ScientificDomainExplorer } from "./ScientificDomainExplorer";
import { SparkTimingScope, SparkTimingCard, StageBadge } from "./SparkTimings";
import { LazyPlot } from "./charts/LazyPlot";
import { DecisionBoundary, Lines, Bars } from "./charts/LabCharts";
import { Card, CardTitle } from "@/components/ui/Card";
import { HeroCard, MetricTile, ReportSkeleton, NarrativeCard } from "./original/reportUi";
import { DatasetSplit, reportSplit } from "./DatasetSplit";
import { useScenarioLab } from "./ScenarioLabContext";
import type { Num, MetricMap, Point, Diagnostics, Report, Model } from "./labTypes";
import { GRID, SELECT, ArxivDashboard, YelpDashboard, AmazonDashboard, HiggsDashboard, Heatmap } from "./TaskVisualizations";
const label:Record<string,string>={f1_micro:"Micro F1",precision_micro:"Precision micro",recall_micro:"Recall micro",precision_macro:"Precision macro",recall_macro:"Recall macro",roc_auc_ovr_macro:"ROC-AUC macro",average_precision_macro:"AP macro",roc_auc_macro:"ROC-AUC macro",roc_auc_micro:"ROC-AUC micro",average_precision_micro:"AP micro",precision_samples:"Precision samples",recall_samples:"Recall samples",qwk:"QWK",accuracy:"Accuracy",zero_one_loss:"Error rate",balanced_accuracy:"Balanced Accuracy",mcc:"MCC",kappa:"Cohen’s Kappa",f1_macro:"Macro F1",f1_weighted:"Weighted F1",precision:"Precision (+)",recall:"Recall (+)",sensitivity:"Sensitivity / TPR",specificity:"Specificity / TNR",npv:"NPV",f1:"F1 (+)",f05:"F0.5",f2:"F2",fpr:"FPR",fnr:"FNR",fdr:"FDR",forate:"False omission rate",g_mean:"G-Mean",youden_j:"Youden’s J",csi:"CSI / Jaccard",lr_plus:"LR+",lr_minus:"LR−",log_loss:"Log Loss",brier_score:"Brier Score",brier_skill_score:"Brier Skill Score",ece:"ECE",mce:"MCE",roc_auc:"ROC-AUC",average_precision:"Average Precision",pr_auc_trapezoid:"PR-AUC (trapezoid)",ks:"KS statistic",quadratic_weighted_kappa:"Quadratic Weighted Kappa",ordinal_mae:"Ordinal MAE",ordinal_rmse:"Ordinal RMSE",within_one_accuracy:"Within ±1",cost_per_1000:"Cost / 1000",subset_accuracy:"Subset accuracy",hamming_loss:"Hamming loss",jaccard_samples:"Jaccard samples",f1_samples:"F1 samples",lrap:"Label ranking AP",ranking_loss:"Ranking loss",coverage_error:"Coverage error",label_cardinality:"Label cardinality",label_density:"Label density",predicted_cardinality:"Predicted cardinality",hierarchical_precision:"Hierarchical Precision",hierarchical_recall:"Hierarchical Recall",hierarchical_f1:"Hierarchical F1",level1_accuracy:"Level 1 Accuracy",level2_accuracy:"Level 2 Accuracy",path_exact_accuracy:"Exact Path Accuracy",tree_distance_mean:"Mean Tree Distance",mean_max_membership:"Mean Max Membership",ambiguity_rate:"Ambiguity Rate",membership_entropy:"Membership Entropy",mean_membership_margin:"Membership Margin",mean_max_rule_firing:"Mean Max Rule Firing",n_scored:"Scored Rows"};
const descriptions:Record<string,string>={accuracy:"Доля правильных ответов",balanced_accuracy:"Средний Recall по представленным классам",mcc:"Корреляция факта и прогноза, −1…1",kappa:"Согласие с поправкой на случайность",log_loss:"Штраф за ошибочные вероятности; меньше лучше",brier_score:"Квадратичная ошибка вероятностей; меньше лучше",brier_skill_score:"Улучшение относительно константных вероятностей train",ece:"Средний взвешенный разрыв между вероятностью и частотой",mce:"Максимальный разрыв калибровки",roc_auc:"Разделимость классов",average_precision:"Взвешенная сумма Precision при приросте Recall",pr_auc_trapezoid:"Площадь PR по трапециям, отличается от AP",subset_accuracy:"Полное совпадение множества меток",hamming_loss:"Доля неверных бинарных меток",quadratic_weighted_kappa:"Согласие с квадратичным штрафом за расстояние",ordinal_mae:"Среднее расстояние между классами",cost_per_1000:"Условная стоимость FP + FN на 1000 объектов",hierarchical_f1:"Средний F1 с учётом общего префикса пути в дереве категорий",path_exact_accuracy:"Доля объектов с полностью совпавшим путём категории",tree_distance_mean:"Среднее число несовпадающих уровней пути",mean_max_membership:"Средняя максимальная степень принадлежности к одному из классов",ambiguity_rate:"Доля объектов с максимальной степенью принадлежности ниже 0.60",membership_entropy:"Нормированная энтропия нечётких степеней принадлежности",mean_membership_margin:"Средняя разница степеней принадлежности двух классов",mean_max_rule_firing:"Средняя максимальная сила срабатывания fuzzy-правила"};
const arxivLabels:Record<string,string>={hamming_accuracy:"Hamming accuracy",jaccard_micro:"Jaccard micro",precision_weighted:"Precision weighted",recall_weighted:"Recall weighted"};
const arxivHints:Record<string,string>={f1_macro:"Среднее F1 по доменам с равным весом",f1_micro:"F1 по суммарным TP, FP и FN всех доменов",f1_samples:"Среднее F1 по статьям; два пустых множества считаются совпавшими",precision_macro:"Среднее Precision по доменам с равным весом",recall_macro:"Среднее Recall по доменам с равным весом",precision_micro:"Доля верных среди всех присвоенных меток: TP/(TP+FP)",recall_micro:"Доля найденных среди всех фактических меток: TP/(TP+FN)",hamming_accuracy:"Доля правильных бинарных решений по всем парам статья–домен; 1 − Hamming loss. Не равно subset accuracy.",jaccard_samples:"Среднее пересечение / объединение наборов меток по статьям",jaccard_micro:"Суммарные TP / (TP + FP + FN)",average_precision_macro:"Среднее AP по доменам; приближение по гистограммам",average_precision_micro:"AP по объединённым бинарным меткам; приближение по гистограмме",roc_auc_macro:"Среднее ROC-AUC по доменам; приближение по гистограммам",roc_auc_micro:"ROC-AUC по объединённым бинарным меткам; приближение по гистограмме",lrap:"Средняя доля релевантных меток в верхней части ранжирования",ranking_loss:"Доля неверно упорядоченных пар меток; меньше лучше",coverage_error:"Среднее число верхних позиций ранжирования для покрытия всех истинных меток; меньше лучше",log_loss:"Средняя бинарная log loss по всем парам статья–домен; меньше лучше",brier_score:"Средний квадрат ошибки вероятности по всем парам статья–домен; меньше лучше",brier_skill_score:"1 − Brier / Brier константных train prior; выше лучше",ece:"Средний взвешенный разрыв калибровки по объединённым меткам; меньше лучше",mce:"Максимальный разрыв калибровки по объединённым меткам; меньше лучше",label_cardinality:"Среднее число фактических целевых меток на статью",predicted_cardinality:"Среднее число присвоенных целевых меток на статью",label_density:"Средняя доля фактических целевых меток из всех доменов",f1_weighted:"Среднее F1 по доменам с весами по фактической поддержке",precision_weighted:"Среднее Precision по доменам с весами по фактической поддержке",recall_weighted:"Среднее Recall по доменам с весами по фактической поддержке"};
const fmt=(x:Num|undefined,d=4)=>x==null||!Number.isFinite(x)?"—":Number.isInteger(x)&&Math.abs(x)>1?x.toLocaleString("ru-RU"):x.toFixed(d);
const title=(k:string)=>label[k]??k.replace(/_/g," ");
const chip=(active:boolean)=>`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${active?"border-primary-500/40 bg-primary-500/15 text-primary-500":"border-border text-slate-500 hover:bg-slate-500/10"}`;
function normalizeHistogram(rows:Point[]):Point[]{const negative=rows.reduce((a,b)=>a+(b.negative??0),0),positive=rows.reduce((a,b)=>a+(b.positive??0),0);return rows.map(r=>({...r,negative:(r.negative??0)/Math.max(1,negative),positive:(r.positive??0)/Math.max(1,positive)}));}
function DiagnosticPanel({d,classes,best}:{d?:Diagnostics;classes:string[];best:string|null}){if(!d)return null;const shap=d.shap;return <div className="space-y-5"><p className="text-xs text-slate-500">Диагностические графики относятся к моделям, указанным в названиях. Интерпретация лучшей модели: {best}.</p><div className="grid grid-cols-1 lg:grid-cols-2 gap-5 [&>*]:min-w-0">{d.learning_curve&&<Lines name="Learning Curve · Logistic Regression" data={d.learning_curve} x="x" keys={["train","validation"]}/>}{d.validation_curve&&<Lines name="Validation Curve · Logistic Regression / C" data={d.validation_curve} x="x" keys={["train","validation"]}/>}{d.decision_boundary&&<DecisionBoundary data={d.decision_boundary} classes={classes}/>}{d.pdp_ice&&<Lines name={`PDP / ICE · ${d.pdp_ice.feature} → ${d.pdp_ice.target}`} data={d.pdp_ice.rows} x="x" keys={["mean",...Object.keys(d.pdp_ice.rows[0]??{}).filter(k=>k.startsWith("ice"))]}/>}</div>{d.correlation&&<Card><CardTitle>Корреляции признаков · train</CardTitle><StageBadge kind="diagnostics"/><div className="overflow-x-auto mt-3"><table className="w-full text-xs text-center"><thead><tr><th></th>{d.correlation.features.map(f=><th key={f} className="p-2">{f}</th>)}</tr></thead><tbody>{d.correlation.matrix.map((r,i)=><tr key={i}><th className="p-2">{d.correlation!.features[i]}</th>{r.map((v,j)=><td key={j} className="p-2 rounded" style={{background:`rgba(${v>=0?"99,102,241":"244,63,94"},${Math.abs(v)*.65})`}}>{fmt(v,2)}</td>)}</tr>)}</tbody></table></div></Card>}{shap&&<div className="grid grid-cols-1 lg:grid-cols-2 gap-5 [&>*]:min-w-0"><Bars name={`SHAP · mean |value| · ${shap.target}`} data={shap.features.map((f,i)=>({name:f,impact:shap.values.reduce((s,r)=>s+Math.abs(r[i]),0)/shap.values.length}))} keys={["impact"]}/><Card><CardTitle>SHAP · объяснение первого объекта validation</CardTitle><StageBadge kind="diagnostics"/><p className="text-xs text-slate-500 mt-2">Base value: {fmt(shap.base_values[0])} · target: {shap.target}</p>{shap.features.map((f,i)=><div key={f} className="flex items-center justify-between border-b border-border py-2 text-xs"><span>{f}</span><b style={{color:shap.values[0][i]>=0?"#10b981":"#f43f5e"}}>{fmt(shap.values[0][i])}</b></div>)}</Card></div>}{d.optuna&&<Lines name="Optuna · train CV score per trial" data={d.optuna} x="x" keys={["score"]}/>}{d.bootstrap&&<Card><CardTitle>Bootstrap · fixed model</CardTitle><StageBadge kind="diagnostics"/><p className="font-mono text-lg mt-3">95% CI: {fmt(d.bootstrap.lo)} — {fmt(d.bootstrap.hi)}</p><p className="text-xs text-slate-500 mt-1">{d.bootstrap.metric} · {d.bootstrap.replicates} реплик · IID-допущение; не учитывает подбор модели.</p></Card>}{d.errors&&<Card><CardTitle>Ошибки лучшей модели</CardTitle><StageBadge kind="diagnostics"/>{d.errors.length?d.errors.map((e,i)=><div key={i} className="border-b border-border py-2 text-xs"><b>{e.actual} → {e.predicted}</b> · confidence {fmt(e.confidence)}<div className="text-slate-500 mt-1">{Object.entries(e.features).map(([k,v])=>`${k}: ${v}`).join(" · ")}</div></div>):<p className="text-sm mt-3">Ошибок на данном holdout нет.</p>}</Card>}</div>}

const TASKS: Record<string, { heading: string; kind: string; metrics: string[]; tiles: string[]; quality: string[] }> = {
  arxiv_multilabel: {heading:"arXiv · миллионы статей",kind:"Многометочная · несколько тегов на статью",metrics:["f1_macro","f1_micro","f1_samples","precision_micro","recall_micro","subset_accuracy","hamming_loss","jaccard_samples","lrap","ranking_loss","average_precision_macro","roc_auc_macro"],tiles:["f1_macro","f1_micro","f1_samples","precision_macro","recall_macro","precision_micro","recall_micro","subset_accuracy","hamming_accuracy","hamming_loss","jaccard_samples","jaccard_micro","average_precision_macro","average_precision_micro","roc_auc_macro","roc_auc_micro","lrap","ranking_loss","coverage_error","log_loss","brier_score","brier_skill_score","ece","mce","label_cardinality","predicted_cardinality","label_density","f1_weighted","precision_weighted","recall_weighted"],quality:["f1_macro","f1_micro","f1_samples","lrap"]},
  yelp_reviews: {heading:"Yelp Reviews · 6.99 млн",kind:"Порядковая · рейтинг 1–5 звёзд",metrics:["f1_macro","quadratic_weighted_kappa","ordinal_mae","ordinal_rmse","within_one_accuracy","accuracy","balanced_accuracy","mcc","f1_weighted","roc_auc_ovr_macro","average_precision_macro"],tiles:["quadratic_weighted_kappa","ordinal_mae","ordinal_rmse","within_one_accuracy","f1_macro","accuracy","balanced_accuracy","mcc","f1_weighted","precision_macro","recall_macro","precision_micro","recall_micro","log_loss","brier_score","brier_skill_score","roc_auc_ovr_macro","average_precision_macro","ece","mce"],quality:["quadratic_weighted_kappa","f1_macro","f1_weighted","within_one_accuracy"]},
  amazon_hierarchical: {heading:"Amazon Taxonomy · ~1.6 млн",kind:"Иерархическая · дерево категорий",metrics:["hierarchical_f1","hierarchical_precision","hierarchical_recall","path_exact_accuracy","level1_accuracy","level2_accuracy","tree_distance_mean","f1_macro","balanced_accuracy","mcc","f1_weighted"],tiles:["hierarchical_f1","hierarchical_precision","hierarchical_recall","path_exact_accuracy","level1_accuracy","level2_accuracy","tree_distance_mean","f1_macro","balanced_accuracy","mcc"],quality:["level1_accuracy","level2_accuracy","path_exact_accuracy","hierarchical_f1"]},
  higgs_fuzzy: {heading:"HIGGS · 11 млн",kind:"Нечёткая · степень принадлежности",metrics:["f1","mcc","roc_auc","average_precision","pr_auc_trapezoid","precision","recall","specificity","balanced_accuracy","accuracy","fpr"],tiles:["f1","mcc","roc_auc","average_precision","precision","recall","balanced_accuracy","accuracy","specificity","fpr"],quality:["f1","mcc","roc_auc","average_precision"]},
};
export const isModernLabTask = (task:string) => Object.prototype.hasOwnProperty.call(TASKS,task);
const finite = (v:unknown): v is number => typeof v === "number" && Number.isFinite(v);
const lower = (k:string) => /loss|error|cost|brier_score|ece|mce|mae|rmse|distance|ambiguity_rate|entropy|train_seconds|inference_seconds/i.test(k);
const FAMILIES=["Baseline","Линейные","Деревья","Бустинг","SVM","Bayes","KNN","Нейросети","Иерархические","Нечёткие","Другие"];
export function modelFamily(model:Model):string {
 const n=model.name.toLowerCase();
 if ((model as Model & {is_baseline?:boolean}).is_baseline || /baseline|dummy|majority|constant|всегда|случайн|^prior$/.test(n)) return "Baseline";
 if (/fuzzy|неч[её]тк|sugeno|mamdani|anfis|rule[ -]?based/.test(n)) return "Нечёткие";
 if (/hierarch|иерарх|top[ -]?down|local classifier|cascade/.test(n)) return "Иерархические";
 if (/boost|xgb|lightgbm|catboost|\bgbt\b/.test(n)) return "Бустинг";
 if (/forest|tree|дерев|\brf\b|\bdt\b/.test(n)) return "Деревья";
 if (/bayes|naive|\bnb\b/.test(n)) return "Bayes";
 if (/svm|svc|support vector/.test(n)) return "SVM";
 if (/knn|neighbor|neighbour/.test(n)) return "KNN";
 if (/mlp|neural|bert|transformer|нейро/.test(n)) return "Нейросети";
 if (/logreg|logistic|elastic|ridge|ordinal|linear|логист|\blr\b|\bsgd\b/.test(n)) return "Линейные";
 return "Другие";
}
function value(m:Model,k:string):Num|undefined {return k==="train_seconds"?m.train_seconds:k==="inference_seconds"?m.inference_seconds:m.test.metrics[k];}
function display(k:string,v:Num|undefined){if(!finite(v))return "—";if(k==="train_seconds"||k==="inference_seconds")return `${Number(v.toFixed(2))} с`;return /^(accuracy|balanced_accuracy|subset_accuracy|within_one_accuracy|path_exact_accuracy|level[12]_accuracy|fpr|fnr|recall|specificity|ambiguity_rate)$/.test(k)?`${(100*v).toFixed(2)}%`:fmt(v);}
export function comparisonColumns(report:Report):string[]{
 const config=TASKS[report.task];
 const candidates=Array.from(new Set([report.selection_metric,...(config?.metrics??[]),"train_seconds"]));
 return candidates.filter(k=>report.models.some(m=>finite(value(m,k))));
}
export function orderedModels(models:Model[],metric:string){return [...models].sort((a,b)=>{const x=value(a,metric),y=value(b,metric);if(!finite(x))return finite(y)?1:0;if(!finite(y))return -1;return lower(metric)?x-y:y-x;});}
const metricLabel=(k:string)=>k==="train_seconds"?"Время обучения":k==="inference_seconds"?"Время инференса":title(k);
function FamilyPicker({report,model,select}:{report:Report;model:Model;select:(m:Model)=>void}){
 const family=modelFamily(model),best=report.models.find(m=>m.name===report.best_model);
 return <div className="space-y-3"><div className="flex flex-wrap gap-3 items-center"><div role="group" aria-label="Семейство моделей" className="flex flex-wrap flex-1 gap-1 rounded-xl border border-border p-1 min-w-0">{FAMILIES.filter(f=>report.models.some(m=>modelFamily(m)===f)).map(f=><button type="button" key={f} aria-pressed={family===f} onClick={()=>{const next=best&&modelFamily(best)===f?best:report.models.find(m=>modelFamily(m)===f);if(f!==family&&next)select(next);}} className={`min-w-[5rem] flex-1 rounded-lg px-3 py-2 text-xs font-semibold transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400 ${family===f?"bg-gradient-to-b from-indigo-400 to-indigo-600 text-white shadow-lg shadow-indigo-500/30":"hover:bg-slate-500/10"}`}>{f}{best&&modelFamily(best)===f?" ★":""}</button>)}</div><a href={`#${report.task}-comparison`} className="rounded-xl border border-border px-4 py-2 text-sm font-medium hover:border-primary-500/50">Сравнить</a></div><div role="group" aria-label="Выбор модели" className="flex flex-wrap gap-2">{report.models.filter(m=>modelFamily(m)===family).map(m=><button type="button" key={m.name} aria-pressed={m.name===model.name} onClick={()=>select(m)} className={`rounded-full border px-5 py-2 text-sm font-medium transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400 ${m.name===model.name?"border-indigo-500 bg-gradient-to-b from-indigo-400 to-indigo-600 text-white shadow-lg shadow-indigo-500/30":"border-border hover:border-indigo-500/50"}`}>{m.name}{m.name===report.best_model?" ★":""}</button>)}</div></div>;
}
function ModelButton({ run, active, onSelect, filterId }: { run: {name:string;best:boolean;source:string}; active: boolean; onSelect: () => void; filterId: string }) {
  return <button type="button" aria-pressed={active} className="mc-btn" onClick={onSelect}>
    <span aria-hidden="true" className="mc-spin mc-spin-blur" style={{ filter: `blur(2em) url(#${filterId}-1)` }} />
    <span aria-hidden="true" className="mc-spin mc-spin-intense" style={{ filter: `blur(.25em) url(#${filterId}-2)` }} />
    <span className="mc-border"><span aria-hidden="true" className="mc-spin mc-spin-inside" style={{ filter: `blur(2px) url(#${filterId}-3)` }} /><span className="mc-face"><b>{run.name}{run.best ? " ★" : ""}</b><small>{run.source}</small></span></span>
  </button>;
}

function Comparison({report,model,select}:{report:Report;model:Model;select:(m:Model)=>void}){
 const [sort,setSort]=useState(report.selection_metric);
 const filterId=`${report.task}-mc-${useId().replace(/[^a-zA-Z0-9_-]/g,"")}`;
 const columns=comparisonColumns(report),metric=columns.includes(sort)?sort:columns[0]??report.selection_metric;
 return <Card id={`${report.task}-comparison`} className="mc-comparison !p-4 space-y-3 scroll-mt-24">
    <svg aria-hidden="true" style={{position:"absolute",width:0,height:0}}>
      <filter id={`${filterId}-1`} x="-100%" y="-100%" width="300%" height="300%"><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 9 0" /></filter>
      <filter id={`${filterId}-2`} x="-100%" y="-100%" width="300%" height="300%"><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 3 0" /></filter>
      <filter id={`${filterId}-3`} x="-100%" y="-100%" width="300%" height="300%"><feColorMatrix values="1 0 0.2 0 0  0 1 0.2 0 0  0 0 1 0.2 0  0 0 0 2 0" /></filter>
    </svg>
 <div className="flex flex-wrap justify-between items-end gap-3"><div><CardTitle>Сравнение всех моделей</CardTitle><p className="text-xs mt-1 opacity-70">★ — выбор по validation. Метрики таблицы рассчитаны на test. «—» — неприменимо или не рассчитано.</p></div><select aria-label="Сортировка моделей" className="mc-sort rounded-lg border border-border px-3 py-2 text-xs max-w-full" value={metric} onChange={e=>setSort(e.target.value)}>{columns.map(k=><option key={k} value={k}>{metricLabel(k)}</option>)}</select></div>
 <div className="mc-table-wrap"><table className="mc-table"><colgroup><col className="mc-col-model"/>{columns.map(k=><col key={k} className={k.endsWith("seconds")?"mc-col-time":undefined}/>)}</colgroup><thead><tr><th className="text-left">Модель</th>{columns.map(k=><th key={k} scope="col" aria-sort={k===metric?(lower(k)?"ascending":"descending"):"none"}><button type="button" onClick={()=>setSort(k)}>{metricLabel(k)}{k===metric?(lower(k)?" ↑":" ↓"):""}</button></th>)}</tr></thead><tbody>{orderedModels(report.models,metric).map(m=><tr key={m.name} className="border-t border-border"><td className="mc-model-cell"><ModelButton run={{name:m.name,best:m.name===report.best_model,source:"lab.json"}} active={m.name===model.name} onSelect={()=>select(m)} filterId={filterId}/></td>{columns.map(k=><td key={k} data-label={metricLabel(k)} className="text-right font-mono"><span className="mc-value">{display(k,value(m,k))}</span></td>)}</tr>)}</tbody></table></div></Card>;
}

function Dataset({report}:{report:Report}){
 const meta=report as Report&{text_dim?:number;feature_count?:number};
 const attribute=report.kind==="multilabel"?"Меток":report.task==="higgs_fuzzy"?"Признаков":"Классов";
 const value=report.task==="higgs_fuzzy"?meta.feature_count??28:report.classes.length;
 return <DatasetSplit sizes={reportSplit(report)} attribute={attribute} value={value} source="Разбиение корпуса до ограничения обучающей выборки · lab.json"/>;
}
const READING: Record<string,{data:string;metric:string;detail:string;rules:Record<string,string>}> = {
 arxiv_multilabel:{data:"Заголовок и аннотация научной статьи преобразуются в TF-IDF. Целевые метки — наиболее частые научные домены, выбранные по train. У статьи может быть несколько меток или ни одной из целевых.",metric:"Macro F1 усредняет F1 по доменам с одинаковым весом. Micro F1 отражает качество по всем бинарным решениям, а Subset accuracy требует полного совпадения набора меток.",detail:"Каждый домен оценивается независимо. Индивидуальные пороги подбираются на validation. Карта показывает SVD-проекцию текстовых признаков test; близость точек не гарантирует совпадения тематики. Созвездие показывает оценки доменов выбранной статьи.",rules:{macro:"Macro F1 — равный вес каждому домену",threshold:"Пороги Explorer не меняют опубликованные метрики test",hamming:"Hamming loss — доля ошибочных бинарных меток; меньше лучше",map:"Цвет точки не означает единственную категорию"}},
 yelp_reviews:{data:"Текст отзыва → рейтинг 1–5 звёзд. Дата, ID и votes исключены из признаков; дата используется для хронологического разбиения.",metric:"Macro F1 — критерий выбора модели по validation. Quadratic Weighted Kappa учитывает порядок звёзд и сильнее штрафует далёкие ошибки.",detail:"Ordinal MAE показывает среднее отклонение в звёздах, Within ±1 — долю прогнозов с ошибкой не более одной звезды. Знак ошибки на карте рейтингов показывает завышение или занижение оценки.",rules:{macro:"Macro F1 — равный вес каждой оценке",qwk:"QWK учитывает расстояние между звёздами",mae:"Ordinal MAE: меньше лучше",time:"Test — более поздние отзывы, не случайная выборка"}},
 amazon_hierarchical:{data:"Текстовые признаки метаданных товаров используются для определения пути категории. Целевые категории и main_category исключены из входных признаков.",metric:"Hierarchical F1 учитывает совпавший префикс пути. Exact Path Accuracy требует полного совпадения всех уровней категории.",detail:"Дерево позволяет оценить качество маршрутизации по корневым категориям и дочерним ветвям. Ошибка внутри правильной ветви отличается от ошибки выбора корня.",rules:{prefix:"Hierarchical F1 учитывает частичное совпадение пути",exact:"Exact Path Accuracy — только полное совпадение",distance:"Tree distance: меньше лучше",split:"Разбиение по parent_asin отделяет товары между выборками"}},
 higgs_fuzzy:{data:"HIGGS — симулированные события физики частиц: Signal и Background. Исходные 28 числовых признаков описывают кинематику событий; нечёткая модель использует собственные признаки и правила.",metric:"F1 положительного класса Signal — критерий выбора модели по validation. Precision и Recall отражают компромисс между ложными сигналами и пропусками.",detail:"Степени принадлежности и сила срабатывания правил характеризуют нечёткое решение; это не автоматически калиброванные вероятности. Симулятор демонстрирует поведение нечётких правил, а не изменяет test-метрики.",rules:{f1:"F1 Signal — основной критерий сравнения",membership:"Степень принадлежности не равна гарантированной вероятности",ambiguity:"Ambiguity rate описывает неоднозначные решения",test:"Итоговые метрики рассчитываются на независимом test"}},
};
function ReadingCard({report,model,task}:{report:Report;model:Model;task:string}){
 const r=READING[task]; if(!r)return null;
 const best=report.models.find(m=>m.name===report.best_model);
 const metric=report.selection_metric;
 const result=best?`${best.name} — выбор по validation: ${title(metric)} = ${display(metric,best.validation.metrics[metric])}; на test: ${display(metric,best.test.metrics[metric])}.`:"Лучшая модель в отчёте не указана.";
 return <NarrativeCard items={[
  {title:"Данные",text:r.data}, {title:"Метрика",text:r.metric},
  {title:"Особенности интерпретации",text:r.detail}, {title:"Вывод исходного отчёта",text:result},
  {title:"Разбиение",text:report.split_note}, {title:"Источник",text:report.source},
  {title:"Выбранная модель",text:model.note},
  {title:"Примечания к эксперименту",text:(report.notes??[]).join(" ")},
  {title:"Не завершились",text:(report.failed??[]).map(f=>`${f.name}: ${f.error}`).join("; ")},
 ]} rules={r.rules}/>;
}
function ModelGraphs({report,model,task,classIdx,setClass}:{report:Report;model:Model;task:string;classIdx:number;setClass:(i:number)=>void}){
 const ev=model.test,curve=ev.probability?.[classIdx],ml=task==="arxiv_multilabel",binary=task==="higgs_fuzzy",fuzzy=binary&&/fuzzy|неч[её]тк/i.test(model.name),ordinal=task==="yelp_reviews";
 const matrix=ml?ev.label_confusions?.[classIdx]:ev.confusion_matrix;
 const classes=ml?["Нет метки","Есть метка"]:report.classes;
 const classRows=report.classes.map((name,i)=>({name,precision:ev.per_class?.[i]?.precision??null,recall:ev.per_class?.[i]?.recall??null,f1:ev.per_class?.[i]?.f1??null}));
 const thresholds=(curve?.thresholds??[]).slice().sort((a,b)=>Number(a.threshold)-Number(b.threshold));
 const hasCurve=!!curve?.curves?.length;
 const hasOvR=ev.probability?.some(c=>c?.curves?.length||c?.thresholds?.length);
 return <section className="space-y-4"><div className="flex flex-wrap justify-between items-center gap-3"><h2 className="text-base font-semibold">Графики выбранной модели</h2>{hasOvR&&!binary&&<label className="text-xs flex items-center gap-2">{ml?"Тематическая метка":"Класс OvR"}<select className={SELECT} value={classIdx} onChange={e=>setClass(Number(e.target.value))}>{report.classes.map((c,i)=><option key={c} value={i}>{c}</option>)}</select></label>}</div>
 <div className={GRID}>
 {matrix?.length&&!ordinal?<Heatmap title={ml?`Confusion matrix · ${report.classes[classIdx]}`:"Confusion matrix"} classes={classes} matrix={matrix} mode={task==="amazon_hierarchical"?"row":"count"} height={task==="amazon_hierarchical"?Math.min(800,Math.max(350,classes.length*23+100)):300}/>:null}
 {classRows.some(r=>[r.precision,r.recall,r.f1].some(finite))&&<Bars name="Precision / Recall / F1 по классам" data={classRows} keys={["precision","recall","f1"]}/>}
 {hasCurve&&curve&&<><Lines name={`ROC OvR · AUC ${fmt(curve.roc_auc)}`} data={curve.curves} x="fpr" keys={["tpr"]} diagonal unit/><Lines name={`PR · AP ${fmt(curve.average_precision)}`} data={curve.curves} x="recall" keys={["precision"]} reference={curve.prevalence} unit/>{curve.curves.some(r=>finite(r.gain))&&<Lines name="Cumulative gains" data={curve.curves} x="population" keys={["gain"]} diagonal unit/>}{curve.curves.some(r=>finite(r.lift))&&<Lines name="Cumulative lift" data={curve.curves} x="population" keys={["lift"]} reference={1}/>}</>}
 {!!curve?.histogram?.length&&<Lines name={fuzzy?"Fuzzy membership distribution · actual positive / negative":"Probability distribution · actual positive / negative"} data={normalizeHistogram(curve.histogram)} x="score" keys={["negative","positive"]}/>}
 {!!thresholds.length&&<><Lines name={`KS curve · ${fmt(curve?.ks)}`} data={thresholds.map(r=>({threshold:r.threshold,tpr:r.recall??null,fpr:r.fpr??(r.specificity==null?null:1-r.specificity)}))} x="threshold" keys={["tpr","fpr"]}/><Lines name="Метрики от порога" data={thresholds} x="threshold" keys={["precision","recall","f1"]}/><Lines name="MCC / G-Mean / Youden J" data={thresholds} x="threshold" keys={["mcc","g_mean","youden_j"]}/></>}
 </div>
 {fuzzy&&<p className="text-xs text-slate-500">ROC/PR и пороговые кривые относятся к степеням поддержки Signal. Калибровка вероятностей для нечётких степеней не рассчитывается.</p>}
 </section>;
}
function DiagnosticsSection({report,model,task}:{report:Report;model:Model;task:string}){
 const config=TASKS[task],ev=model.test,ml=task==="arxiv_multilabel",fuzzy=task==="higgs_fuzzy",selection=report.selection_metric;
 const splitRows=report.classes.map((name,i)=>({name,train:report.split_counts?.train?.[i]??null,validation:report.split_counts?.validation?.[i]??null,test:report.split_counts?.test?.[i]??null}));
 const compare=report.models.map(m=>({name:m.name,validation:m.validation.metrics[selection]??null,holdout:m.test.metrics[selection]??null}));
 const quality=report.models.map(m=>({name:m.name,...Object.fromEntries(config.quality.map(k=>[k,m.test.metrics[k]??null]))}));
 const times=report.models.filter(m=>finite(m.train_seconds)).map(m=>({name:m.name,seconds:m.train_seconds??null}));
 const inference=report.models.filter(m=>finite(m.inference_seconds)).map(m=>({name:m.name,seconds:m.inference_seconds??null}));
 const cv=report.models.filter(m=>m.cv_scores?.length&&m.cv_scores.every(finite)).map(m=>({name:m.name,min:Math.min(...m.cv_scores!),mean:m.cv_scores!.reduce((a,b)=>a+b,0)/m.cv_scores!.length,max:Math.max(...m.cv_scores!)}));
 const gap=report.models.filter(m=>finite(m.validation.metrics[selection])&&finite(m.test.metrics[selection])).map(m=>({name:m.name,delta:m.test.metrics[selection]!-m.validation.metrics[selection]!}));
 const specialized=fuzzy?["mean_max_membership","ambiguity_rate","membership_entropy","mean_membership_margin","mean_max_rule_firing"].filter(k=>finite(ev.metrics[k])).map(k=>({name:title(k),value:ev.metrics[k]})):[];
 const meta=report as Report&{hierarchy?:{root_counts?:{name:string;count:number}[];class_counts?:{name:string;count:number}[]};timings?:Record<string,number>;stage_timings?:Record<string,number>;spark_info?:Record<string,unknown>};
 const timed=Object.entries(meta.stage_timings??meta.timings??{}).filter(([,v])=>finite(v)).map(([name,seconds])=>({name,seconds}));
 return <section className="space-y-4"><h2 className="text-base font-semibold">Диагностика обучения и данных</h2><div className={GRID}>
 {splitRows.some(r=>[r.train,r.validation,r.test].some(finite))&&<Bars name={ml?"Частоты меток по выборкам":"Распределение классов по выборкам"} data={splitRows} keys={["train","validation","test"]}/>}
 {compare.some(r=>finite(r.validation)||finite(r.holdout))&&<Bars name={`Validation / контрольная выборка · ${title(selection)}`} data={compare} keys={["validation","holdout"]}/>}
 {quality.length>0&&<Bars name="Сравнение основных показателей моделей" data={quality} keys={config.quality}/>}
 {gap.length>0&&<Bars name={`Изменение качества после validation · ${title(selection)}`} data={gap} keys={["delta"]}/>}
 {times.length>0&&<Bars name="Время обучения моделей · секунды" data={times} keys={["seconds"]}/>}
 {inference.length>0&&<Bars name="Время инференса · секунды" data={inference} keys={["seconds"]}/>}
 {cv.length>0&&<Bars name="CV train · min / mean / max" data={cv} keys={["min","mean","max"]}/>}
 {specialized.length>0&&<Bars name="Степени принадлежности и неопределённость" data={specialized} keys={["value"]}/>}
 {!!meta.hierarchy?.root_counts?.length&&<Bars name="Распределение по корневым категориям" data={meta.hierarchy.root_counts} keys={["count"]}/>}
 {!!meta.hierarchy?.class_counts?.length&&<Bars name="20 наиболее частых конечных категорий" data={meta.hierarchy.class_counts.slice(0,20)} keys={["count"]}/>}
 {timed.length>0&&<Bars name="Spark · время этапов, секунды" data={timed} keys={["seconds"]}/>}
 </div>{report.diagnostics&&<DiagnosticPanel d={report.diagnostics} classes={report.classes} best={report.best_model}/>}
 <div className={GRID}>{model.feature_importance?.length?<Bars name="Важность признаков" data={model.feature_importance.slice(0,12).map(x=>({name:x.name,value:x.value}))} keys={["value"]}/>:null}{ev.calibration?.length?<Lines name={ml?"Calibration · micro":fuzzy?"Calibration · Signal":"Calibration · top-label"} data={ev.calibration} x="predicted" keys={["observed"]} diagonal unit/>:null}</div>
 </section>;
}
export function ModernLabDashboard({task,heading}:{task:string;heading:string}){
 const state=useScenarioLab(),report=state?.report;
 const [classChoice,setClass]=useState(0);
 if(state?.error)return <Card><CardTitle>{heading}</CardTitle><p className="text-sm mt-3">Отчёт недоступен: {state.error}</p><code className="block text-xs text-primary-500 mt-2 break-all">{state.url}</code><button type="button" className={`${chip(false)} mt-3`} onClick={state.reload}>Повторить загрузку</button></Card>;
 if(!report?.models.length)return <ReportSkeleton/>;
 const config=TASKS[task]; if(!config)return null;
 const model=report.models.find(m=>m.name===state?.chosen)??report.models.find(m=>m.name===report.best_model)??report.models[0];
 const select=(m:Model)=>{state?.choose(m.name);setClass(0);};
 const classIdx=task==="higgs_fuzzy"?Math.min(1,report.classes.length-1):Math.max(0,Math.min(classChoice,report.classes.length-1));
 const availableKeys=Array.from(new Set([report.selection_metric,...config.tiles])).filter(k=>finite(model.test.metrics[k]));
 const keys=task==="arxiv_multilabel"||task==="yelp_reviews"?availableKeys:availableKeys.slice(0,10);
 const best=model.name===report.best_model,baseline=modelFamily(model)==="Baseline";
 const modelBadges=[...(best?[{text:"best · val",tone:"success" as const}]:[]),...(baseline?[{text:"Baseline",tone:"danger" as const}]:[])];
 return <SparkTimingScope report={report} model={model}><div className="space-y-6" data-export-model={model.name} data-export-lab-model={model.name} data-export-split="test" data-export-class={classIdx}>
 <HeroCard kicker={config.heading} title={model.name} badges={modelBadges} value={display(report.selection_metric,model.test.metrics[report.selection_metric])} valueLabel={title(report.selection_metric)} subtitle={config.kind}/>
 <Dataset report={report}/>
 <FamilyPicker report={report} model={model} select={select}/>
 <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">{keys.map(k=><MetricTile key={k} label={task==="arxiv_multilabel"?(arxivLabels[k]??title(k)):title(k)} value={task==="arxiv_multilabel"&&k==="hamming_accuracy"?`${(100*model.test.metrics[k]!).toFixed(2)}%`:display(k,model.test.metrics[k])} hint={task==="arxiv_multilabel"?(arxivHints[k]??descriptions[k]):descriptions[k]} tone={k===report.selection_metric?"text-emerald-500":undefined}/>)}</div>
 <Comparison report={report} model={model} select={select}/>
 {task==="arxiv_multilabel"&&<LazyPlot height={500} label="Scientific Domain Explorer" render={()=> <ScientificDomainExplorer report={report} model={model} onSelectModel={select}/>}/>}
 {task==="arxiv_multilabel"&&<ArxivDashboard key={model.name} report={report} model={model}/>}
 {task==="yelp_reviews"&&<LazyPlot height={500} label="Rating Spectrum Explorer" render={()=> <RatingSpectrumExplorer report={report} model={model} onSelectModel={select}/>}/>}
 {task==="yelp_reviews"&&<YelpDashboard key={model.name} report={report} model={model}/>}
 {task==="amazon_hierarchical"&&<LazyPlot height={500} label="Product Taxonomy Explorer" render={()=> <ProductTaxonomyExplorer report={report} model={model} onSelectModel={select}/>}/>}
 {task==="amazon_hierarchical"&&<AmazonDashboard key={model.name} report={report} model={model}/>}
 {task==="higgs_fuzzy"&&<HiggsCollisionLaboratory report={report} model={model} onSelectModel={select}/>}
 {task==="higgs_fuzzy"&&<HiggsDashboard report={report} hideSimulator/>}
 <ModelGraphs report={report} model={model} task={task} classIdx={classIdx} setClass={setClass}/>
 {task!=="arxiv_multilabel"&&task!=="yelp_reviews"&&task!=="amazon_hierarchical"&&<DiagnosticsSection report={report} model={model} task={task}/>}
 <SparkTimingCard report={report} model={model}/>
 <ReadingCard report={report} model={model} task={task}/>
 </div></SparkTimingScope>;
}
