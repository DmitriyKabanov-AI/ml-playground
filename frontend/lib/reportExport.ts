import { getLoadedLab } from "./reportExportState";
import type { Report } from "@/components/classification/labTypes";

type Obj = Record<string, unknown>;
type Usage = "displayed" | "conditional" | "internal" | "not_displayed" | "unreviewed";
type Entry = { path: string; bytes: number; status: Usage; frontend: string; rows?: number; columns?: {field:string; bytes:number; status:Usage; frontend:string}[] };
const obj = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);
const encoder = new TextEncoder();
const bytes = (v: unknown) => encoder.encode(JSON.stringify(v) ?? "null").length;
const pointer = (v: string) => v.replace(/~/g,"~0").replace(/\//g,"~1");
const finite = (v: unknown) => typeof v === "number" && Number.isFinite(v);
const tasks: Record<string,string> = { flights:"flight_delays", intrusion:"network_intrusion", iris:"iris", accidents:"accident_severity", arxiv:"arxiv_multilabel", yelp:"yelp_reviews", hierarchical:"amazon_hierarchical", fuzzy:"higgs_fuzzy" };
const legacy: Record<string,string> = { "bc-fp":"flights", "bc-fn":"flights", "flight-delay":"flights", "taxi-payment":"intrusion", fraud:"intrusion", digits:"accidents", "cover-type":"accidents" };
const routes: Record<string,string> = { "/flight-delays":"flights", "/network-intrusion":"intrusion", "/iris":"iris", "/accident-severity":"accidents", "/arxiv":"arxiv", "/yelp-reviews":"yelp", "/hierarchical":"hierarchical", "/fuzzy":"fuzzy" };
export function classificationTask(pathname: string, search: string): string | null {
  const path = pathname.replace(/\/$/, "");
  const tab = path === "/classification" ? new URLSearchParams(search).get("tab") ?? "flights" : routes[path];
  if (!tab) return path === "/classification" ? tasks.flights : null;
  const key = Object.prototype.hasOwnProperty.call(legacy,tab) ? legacy[tab] : tab;
  return Object.prototype.hasOwnProperty.call(tasks,key) ? tasks[key] : path === "/classification" ? tasks.flights : null;
}
function timing(url: string) {
  const absolute = new URL(url, window.location.origin).href;
  const e = performance.getEntriesByName(absolute).filter((entry): entry is PerformanceResourceTiming => entry.entryType === "resource").pop();
  return e ? { duration_ms: Math.round(e.duration*100)/100, transfer_bytes:e.transferSize, encoded_body_bytes:e.encodedBodySize, decoded_body_bytes:e.decodedBodySize, waiting_ms:Math.round((e.responseStart-e.requestStart)*100)/100, download_ms:Math.round((e.responseEnd-e.responseStart)*100)/100 } : null;
}
function visibleSnapshot() {
  const main = document.querySelector("main");
  const root = main?.querySelector<HTMLElement>("[data-export-model]");
  const lab = main?.querySelector<HTMLElement>("[data-export-lab-model]");
  return { selected_model:root?.dataset.exportModel ?? lab?.dataset.exportLabModel ?? null,
    manual_threshold: root?.dataset.exportThreshold == null ? null : Number(root.dataset.exportThreshold),
    lab_split:lab?.dataset.exportSplit ?? null, lab_class_index:lab?.dataset.exportClass == null ? null : Number(lab.dataset.exportClass),
    headings:Array.from(main?.querySelectorAll<HTMLElement>("h1,h2,h3,h4") ?? []).filter(e=>e.getClientRects().length>0).map(e=>e.innerText.trim()).filter(Boolean),
    rendered_text:main instanceof HTMLElement ? main.innerText : null,
    note:"Текст текущего DOM на момент клика; не содержит все точки canvas, скрытые вкладки и значения интерактивных подсказок." };
}
const used = (frontend:string): [Usage,string] => ["displayed",frontend];
const conditional = (frontend:string): [Usage,string] => ["conditional",frontend];
const internal = (frontend:string): [Usage,string] => ["internal",frontend];
const unused = (frontend:string): [Usage,string] => ["not_displayed",frontend];
const unknown = (): [Usage,string] => ["unreviewed","Нет подтверждённого соответствия; не удалять автоматически."];
const fallbackMetrics = new Set(["mcc","pr_auc_trapezoid","pr_auc","average_precision","roc_auc","sensitivity","recall","recall_pos","precision","precision_pos","f1","f1_pos","fpr","fp","fn","accuracy","balanced_accuracy"]);
function intrusionUsage(path: string[], model?: Obj): [Usage,string] {
  const [a,b,c,d,e] = path;
  if (!model) {
    if (a === "schema_version") return internal("Проверка формата при загрузке");
    if (a === "best_model") return used("★ и выбор модели по умолчанию");
    if (a === "classes") return used("Подписи классов матрицы ошибок и диагностики");
    if (["kind","selection_metric","costs","split_counts","split_sizes"].includes(a)) return internal("LabDashboard: выбор класса, служебные расчёты; не отдельная карточка");
    if (["notes","failed","generated_at","source","split_note"].includes(a)) return unused("Общая карточка методологии lab.json скрыта для Network; см. также intrusion.meta");
    if (a === "diagnostics") return conditional("DiagnosticPanel, если diagnostics сохранён; отдельные поля могут не отображаться");
    if (a === "intrusion" && b === "eda") return c === "families" ? conditional("Состав трафика: family, n, is_rare") : unused("Из EDA в интерфейсе используется families");
    if (a === "intrusion" && b === "meta") {
      if (["title","subtitle","dataset","n_samples","n_features","split_note"].includes(c)) return used("Hero, сведения о датасете или пояснения");
      if (c === "spark") return conditional("SparkRunCard: этапы, параметры и среда расчёта");
      if (c === "narrative") return ["context","why_hero","why_not_accuracy","why_not_roc_auc","imbalance_methods","main_conclusion","rules"].includes(d) ? used("Как читать результат") : unused("Не входит в список пояснений Network");
      return unknown();
    }
    return unknown();
  }
  if (/trainprior/.test(String(model.name).toLowerCase().replace(/[^a-z0-9]/g,""))) return unused("train prior исключён из переключателя и таблиц Network");
  if (a === "validation") return unused("Validation не показывается: выбор лучшей модели уже сохранён в best_model; графики закреплены на test. Наличие validation.metrics проверяется загрузчиком, поэтому удалять весь раздел без адаптации схемы нельзя.");
  if (a === "name") return used("Название модели, выбор и сравнение");
  if (["is_baseline","experiment_id","origin"].includes(a)) return internal("Семейство, отметки, сопоставимость экспериментов и условия отображения");
  if (a === "train_seconds") return conditional("Время обучения в таблице; baseline не обучаются");
  if (a === "split_counts") return conditional("Test size при отсутствии confusion_matrix; остальные выборки не показываются");
  if (a === "cv_scores") return conditional("CV train · min / mean / max при наличии результатов");
  if (a === "feature_importance") return conditional("Важность признаков: первые 12 name/value, если есть кривая; остальные поля и строки не показываются");
  if (["train_rows","inference_rows","inference_seconds","note"].includes(a)) return unused("Карточки полного отчёта и таблица validation скрыты");
  if (a === "by_family") return conditional("Что именно ловит модель: family, rate, is_rare, flagged, n");
  if (a !== "test") return unknown();
  if (b === "metrics") {
    if (["brier_score","brier_skill_score"].includes(c)) return conditional("Карточка выбранной модели при наличии значения");
    if (fallbackMetrics.has(c)) return conditional("Карточки и сравнение; часть полей используется только как запасной вариант");
    return unused("Не входит в набор метрик Network; полная таблица метрик скрыта");
  }
  if (b === "per_class") return c === "1" && ["recall","precision","f1","fpr","fp","fn"].includes(d) ? conditional("Запасной источник значений карточек и таблицы") : unused("Подробная таблица по классам удалена");
  if (b === "confusion_matrix") return used("Матрица ошибок и расчёт FP/FN, MCC, Recall и других метрик");
  if (b === "label_confusions") return conditional("Запасная матрица в LabDashboard, если присутствует");
  if (b === "threshold" || b === "thresholds") return conditional("Сохранённый порог и настройка чувствительности");
  if (b === "calibration") return conditional("Calibration / Reliability: predicted, observed");
  if (b === "probability") {
    if (c !== "1") return unused("OvR для остальных классов не отображается: выбран положительный класс (индекс 1)");
    if (d === "curves") return conditional("PR: recall, precision; ROC, cumulative gains и lift удалены из Network");
    if (d === "thresholds") return conditional("Метрики от порога, KS, MCC/G-Mean/Youden; counts также для нативной настройки чувствительности");
    if (d === "histogram") return unused("График Probability distribution удалён из Network");
    if (["roc_auc","average_precision","pr_auc_trapezoid","ks","prevalence"].includes(d)) return conditional("Подписи графиков, референс PR и запасные метрики");
    return unknown();
  }
  return unknown();
}
// Inventory partitions major subtrees, without copying their data. Compact UTF-8 bytes
// are an estimate; network transfer size is recorded separately from ResourceTiming.
function arrayColumns(path:string[], value:unknown, model?:Obj) {
  if (!Array.isArray(value) || !value.length || !value.every(obj)) return undefined;
  const key=path.join("/");
  const visible:Record<string,string[]>={
    "test/probability/1/curves":["recall","precision"],
    "test/probability/1/thresholds":["threshold","recall","fpr","specificity","precision","f1","f05","f2","mcc","g_mean","youden_j",...(model?.origin==="notebook"?["tp","fp","fn","tn"]:[])],
    "test/probability/1/histogram":[],
    "test/calibration":["predicted","observed"],
    "feature_importance":["name","value"], "by_family":["family","rate","is_rare","flagged","n"],
    "intrusion/eda/families":["family","n","is_rare"],
  };
  if (!Object.prototype.hasOwnProperty.call(visible,key)) return undefined;
  const totals=new Map<string,number>();
  for(const row of value) for(const [k,v] of Object.entries(row)) totals.set(k,(totals.get(k)??0)+bytes(v));
  return [...totals].map(([field,size])=>({field,bytes:size,status: (visible[key].includes(field)?"conditional":"not_displayed") as Usage,frontend:visible[key].includes(field)?"Входит в данные отображаемого графика; условия описаны у родительского раздела":"Не передаётся как отображаемая ось, серия или подсказка; возможны скрытые расчёты"})).sort((a,b)=>b.bytes-a.bytes);
}
function inventory(data: unknown, task: string) {
  const result: Entry[] = [];
  const add = (path: string[], value: unknown, model?: Obj, relative = path) => {
    const [status, frontend] = task === "network_intrusion" ? intrusionUsage(relative,model) : unknown();
    const columns=task === "network_intrusion" ? arrayColumns(relative,value,model) : undefined;
    result.push({path:"/"+path.map(pointer).join("/"),bytes:bytes(value),status,frontend,...(Array.isArray(value)?{rows:value.length}:{}),...(columns?{columns}:{})});
  };
  if (!obj(data)) return result;
  for (const [k,v] of Object.entries(data)) {
    if (k === "models" && Array.isArray(v)) {
      v.forEach((m,i)=>{
        const prefix=[k,String(i)];
        if (!obj(m)) {add(prefix,m);return;}
        if (task === "network_intrusion" && /trainprior/.test(String(m.name).toLowerCase().replace(/[^a-z0-9]/g,""))) {add(prefix,m,m,["name"]);return;}
        for (const [mk,mv] of Object.entries(m)) {
          if (mk === "validation" && obj(mv) && task === "network_intrusion") {for(const [ek,ev] of Object.entries(mv)) add([...prefix,mk,ek],ev,m,[mk,ek]);continue;}
          if (mk !== "test" || !obj(mv) || task !== "network_intrusion") {add([...prefix,mk],mv,m,[mk]);continue;}
          for (const [ek,ev] of Object.entries(mv)) {
            const p=[mk,ek];
            if (ek === "metrics" && obj(ev)) {for (const [key,val] of Object.entries(ev)) add([...prefix,...p,key],val,m,[...p,key]);}
            else if ((ek === "probability" || ek === "per_class") && Array.isArray(ev)) ev.forEach((row,j)=>{
              const q=[...p,String(j)];
              if (j === 1 && obj(row)) for (const [key,val] of Object.entries(row)) add([...prefix,...q,key],val,m,[...q,key]);
              else add([...prefix,...q],row,m,q);
            });
            else add([...prefix,...p],ev,m,p);
          }
        }
      });
    } else if (task === "network_intrusion" && k === "intrusion" && obj(v)) {
      for (const [a,x] of Object.entries(v)) {
        if (obj(x)) for (const [b,y] of Object.entries(x)) {
          if (b === "narrative" && obj(y)) for (const [c,z] of Object.entries(y)) add([k,a,b,c],z);
          else add([k,a,b],y);
        } else add([k,a],x);
      }
    } else add([k],v);
  }
  return result.sort((a,b)=>b.bytes-a.bytes);
}
async function modelViews(data: unknown, task: string) {
  if (!obj(data) || !Array.isArray(data.models)) return [];
  if (task === "network_intrusion" && data.models.every(m=>obj(m)&&obj(m.test)&&obj(m.test.metrics))) {
    const {intrusionChoices,intrusionRun,intrusionColumns,intrusionFormat,intrusionFamily} = await import("@/components/intrusion/IntrusionModels");
    const report = data as unknown as Report;
    const runs=intrusionChoices(report).map(intrusionRun);
    return data.models.map((m,i)=>{
      const r=runs.find(x=>x.choice.name===m.name);
      if (!r) return {index:i,name:m.name,displayed:false,reason:"Исключена из Network (train prior)",compact_bytes:bytes(m)};
      const metrics=Object.fromEntries(intrusionColumns.map(([key,label])=>[key,{label,value:r.values[key]??null,formatted:intrusionFormat(key,r.values[key])}]));
      const ev=r.choice.lab.test, curve=ev.probability?.[1];
      return {index:i,name:r.choice.name,family:intrusionFamily(r.choice),displayed:true,best:r.best,baseline:r.baseline,compact_bytes:bytes(m),comparison_table:metrics,
        extra_tiles:Object.fromEntries(["brier_score","brier_skill_score"].filter(k=>finite(r.values[k])).map(k=>[k,{value:r.values[k],formatted:intrusionFormat(k,r.values[k])}])),
        graph_data:{split:"test",ovr_class_index:1,confusion_matrix:!!ev.confusion_matrix?.length,roc:false,pr:!!curve?.curves?.length,cumulative_gains:false,cumulative_lift:false,probability_distribution:false,calibration:!!(curve&&ev.calibration?.length),threshold_metrics:!!curve?.thresholds?.length,feature_importance_rows:curve?Math.min(12,r.choice.lab.feature_importance?.length??0):0,attack_families:!!r.choice.lab.by_family?.length},
        note:"Сохранённые значения test. Ручной порог активной модели меняет часть карточек; текущий DOM и значение порога сохранены отдельно."};
    });
  }
  if (["arxiv_multilabel","yelp_reviews","amazon_hierarchical","higgs_fuzzy"].includes(task) && data.models.every(m=>obj(m)&&obj(m.test)&&obj(m.validation))) {
    return data.models.map((m,i)=>({index:i,name:m.name,displayed:true,compact_bytes:bytes(m),
      frontend_sections:["Семейства и выбор модели","Основные метрики тестовой выборки","Сравнение всех моделей","Специализированный интерактивный дашборд","Графики по выбранному классу","Диагностика обучения и данных"],
      splits:["test","validation"].map(split=>{const ev=m[split];return {split,
        metric_fields:obj(ev.metrics)?Object.keys(ev.metrics):[],
        confusion_matrix:!!(ev.confusion_matrix?.length||ev.label_confusions?.length),
        probability_classes:Array.isArray(ev.probability)?ev.probability.map((c:Obj,j:number)=>({class_index:j,curves:!!(Array.isArray(c?.curves)&&c.curves.length),thresholds:!!(Array.isArray(c?.thresholds)&&c.thresholds.length),histogram:!!(Array.isArray(c?.histogram)&&c.histogram.length)})):[],
        calibration:!!ev.calibration?.length};}),
      note:"Основные карточки, таблица и графики используют test; validation используется в диагностике. Fuzzy-симулятор использует сохранённые train-правила. Не все сохранённые поля отображаются. Детальная проверка неиспользуемых полей выполнена только для Network."}));
  }
  return data.models.map((m,i)=>({index:i,name:obj(m)?m.name??null:null,compact_bytes:bytes(m),displayed:null,note:"Для этой задачи детальная привязка полей к элементам не проверена; исходные данные сохранены и текущий экран записан отдельно."}));
}
export async function downloadTaskReport(task: string) {
  // Capture before the first await: the user may change tabs during export.
  if (classificationTask(location.pathname,location.search)!==task) throw Error("Вкладка изменилась. Нажмите скачать ещё раз.");
  const screen=visibleSnapshot();
  const base=`/artifacts/classification/${task}/`;
  const loaded=getLoadedLab(task);
  const observed=performance.getEntriesByType("resource").flatMap(e=>{
    try {const u=new URL(e.name);return u.origin===location.origin && u.pathname.startsWith(base) && /\.json$/i.test(u.pathname)?[u.pathname]:[];} catch{return [];}
  });
  const urls=new Set([base+"lab.json", ...observed]);
  if (task==="flight_delays") urls.add(base+"report.json");
  // Single authoritative lab.json for these tasks; never fetch stale report.json / results.json.
  if (["network_intrusion","iris","accident_severity","arxiv_multilabel","yelp_reviews","amazon_hierarchical","higgs_fuzzy"].includes(task)) {urls.clear();urls.add(base+"lab.json");}
  const sources = await Promise.all([...urls].map(async url=>{
    const pageTiming=timing(url);
    try {
      let data:unknown, source:string, responseBytes:number|null=null;
      if (loaded?.url===url) {data=loaded.data;source="loaded_page_snapshot";}
      else {const response=await fetch(url,{cache:"no-store"});if(!response.ok)throw Error(`HTTP ${response.status}`);const text=await response.text();responseBytes=encoder.encode(text).length;data=JSON.parse(text);source="read_on_export";}
      const fields=inventory(data,task);
      let models:unknown = []; let model_audit_error:string|null = null;
      try { models=await modelViews(data,task); } catch (e) { model_audit_error=e instanceof Error?e.message:String(e); }
      const byStatus:Record<string,number>={};for(const row of fields)byStatus[row.status]=(byStatus[row.status]??0)+row.bytes;
      return {url,status:"ok",source,compact_json_bytes:bytes(data),response_decoded_bytes:responseBytes,initial_resource_timing:pageTiming,export_resource_timing:source==="read_on_export"?timing(url):null,field_bytes_by_status:byStatus,field_inventory:fields,models,model_audit_error,data};
    } catch (e) {return {url,status:"error",error:e instanceof Error?e.message:String(e),initial_resource_timing:pageTiming};}
  }));
  if (!sources.some(s=>s.status==="ok")) throw Error("Не удалось прочитать ни одного отчёта выбранной задачи.");
  const report={format:"ml-explorer-task-audit",schema_version:1,task,exported_at:new Date().toISOString(),screen,
    audit_legend:{displayed:"Отображается или используется для видимого результата",conditional:"Используется при выборе модели, наличии данных или как fallback; не все вложенные значения обязательно видны",internal:"Служебное поле, участвует в логике",not_displayed:"В проверенном интерфейсе сейчас не отображается; это не разрешение на удаление",unreviewed:"Требуется дополнительная проверка"},
    audit_scope:task==="network_intrusion"?"Статическая карта использования полей Network по текущему коду; не трассировка исполнения. Другие сценарии не проверяются этим правилом.":"Исходные JSON, список моделей, размеры и текущий экран; детальная карта использования полей пока реализована для Network Intrusion.",
    size_note:"Размеры полей — компактный UTF-8 JSON значений без ключей/разделителей внешнего объекта; не складываются точно в размер исходного файла. ResourceTiming — фактические показатели браузера, если доступны; нули могут означать кеш или недоступный размер. Данные не удаляются.",
    scope_note:"Исходные JSON выбранной задачи; бинарные карты, изображения, датасеты и файлы моделей не включаются. Источник read_on_export прочитан заново и может отличаться от ранее загруженного.",sources};
  const blob=new Blob([JSON.stringify(report,null,2)],{type:"application/json;charset=utf-8"});
  const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=`${task}_Report.json`;document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),30_000);
}
