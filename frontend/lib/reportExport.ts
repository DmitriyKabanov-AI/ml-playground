import { getLoadedLab } from "./reportExportState";

type Obj = Record<string, unknown>;
type Usage = "displayed" | "conditional" | "internal" | "not_displayed" | "unreviewed";
type Entry = { path: string; bytes: number; status: Usage; frontend: string; rows?: number; columns?: {field:string; bytes:number; status:Usage; frontend:string}[] };
const obj = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);
const encoder = new TextEncoder();
const bytes = (v: unknown) => encoder.encode(JSON.stringify(v) ?? "null").length;
const pointer = (v: string) => v.replace(/~/g,"~0").replace(/\//g,"~1");
const finite = (v: unknown) => typeof v === "number" && Number.isFinite(v);
const tasks: Record<string,string> = { flights:"flight_delays", iris:"iris", accidents:"accident_severity", arxiv:"arxiv_multilabel", yelp:"yelp_reviews", hierarchical:"amazon_hierarchical" };
const legacy: Record<string,string> = { "bc-fp":"flights", "bc-fn":"flights", "flight-delay":"flights", "taxi-payment":"flights", fraud:"flights", digits:"accidents", "cover-type":"accidents" };
const routes: Record<string,string> = { "/flight-delays":"flights", "/iris":"iris", "/accident-severity":"accidents", "/arxiv":"arxiv", "/yelp-reviews":"yelp", "/hierarchical":"hierarchical" };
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
const unknown = (): [Usage,string] => ["unreviewed","Нет подтверждённого соответствия; не удалять автоматически."];
function inventory(data: unknown, task: string) {
  const result: Entry[] = [];
  const add = (path: string[], value: unknown) => {
    const [status, frontend] = unknown();
    result.push({path:"/"+path.map(pointer).join("/"),bytes:bytes(value),status,frontend,...(Array.isArray(value)?{rows:value.length}:{})});
  };
  if (!obj(data)) return result;
  for (const [k,v] of Object.entries(data)) {
    if (k === "models" && Array.isArray(v)) {
      v.forEach((m,i)=>{
        const prefix=[k,String(i)];
        if (!obj(m)) {add(prefix,m);return;}
        for (const [mk,mv] of Object.entries(m)) add([...prefix,mk],mv);
      });
    } else add([k],v);
  }
  return result.sort((a,b)=>b.bytes-a.bytes);
}
async function modelViews(data: unknown, task: string) {
  if (!obj(data) || !Array.isArray(data.models)) return [];
  if (["arxiv_multilabel","yelp_reviews","amazon_hierarchical"].includes(task) && data.models.every(m=>obj(m)&&obj(m.test)&&obj(m.validation))) {
    return data.models.map((m,i)=>({index:i,name:m.name,displayed:true,compact_bytes:bytes(m),
      frontend_sections:["Семейства и выбор модели","Основные метрики тестовой выборки","Сравнение всех моделей","Специализированный интерактивный дашборд","Графики по выбранному классу","Диагностика обучения и данных"],
      splits:["test","validation"].map(split=>{const ev=m[split];return {split,
        metric_fields:obj(ev.metrics)?Object.keys(ev.metrics):[],
        confusion_matrix:!!(ev.confusion_matrix?.length||ev.label_confusions?.length),
        probability_classes:Array.isArray(ev.probability)?ev.probability.map((c:Obj,j:number)=>({class_index:j,curves:!!(Array.isArray(c?.curves)&&c.curves.length),thresholds:!!(Array.isArray(c?.thresholds)&&c.thresholds.length),histogram:!!(Array.isArray(c?.histogram)&&c.histogram.length)})):[],
        calibration:!!ev.calibration?.length};}),
      note:"Основные карточки, таблица и графики используют test; validation используется в диагностике. Не все сохранённые поля отображаются."}));
  }
  return data.models.map((m,i)=>({index:i,name:obj(m)?m.name??null:null,compact_bytes:bytes(m),displayed:null,note:"Для этой задачи детальная привязка полей к элементам не проверена; исходные данные сохранены и текущий экран записан отдельно."}));
}
export async function downloadTaskReport(task: string) {
  // Capture before the first await: the user may change tabs during export.
  if (classificationTask(location.pathname,location.search)!==task) throw Error("Вкладка изменилась. Нажмите скачать ещё раз.");
  const screen=visibleSnapshot();
  const base=`/artifacts/classification/${task}/`;
  const loaded=getLoadedLab(task);
  // Export exactly the snapshot rendered on the page, never a new or legacy report.
  if (!loaded || loaded.url !== base + "lab.json") throw Error("Дождитесь загрузки lab.json и повторите скачивание.");
  const urls = new Set([base + "lab.json"]);
  const sources = await Promise.all([...urls].map(async url=>{
    const pageTiming=timing(url);
    try {
      const data=loaded.data, source="loaded_page_snapshot";
      const responseBytes: number | null = null;
      const fields=inventory(data,task);
      let models:unknown = []; let model_audit_error:string|null = null;
      try { models=await modelViews(data,task); } catch (e) { model_audit_error=e instanceof Error?e.message:String(e); }
      const byStatus:Record<string,number>={};for(const row of fields)byStatus[row.status]=(byStatus[row.status]??0)+row.bytes;
      return {url,status:"ok",source,compact_json_bytes:bytes(data),response_decoded_bytes:responseBytes,initial_resource_timing:pageTiming,export_resource_timing:null,field_bytes_by_status:byStatus,field_inventory:fields,models,model_audit_error,data};
    } catch (e) {return {url,status:"error",error:e instanceof Error?e.message:String(e),initial_resource_timing:pageTiming};}
  }));
  if (!sources.some(s=>s.status==="ok")) throw Error("Не удалось прочитать ни одного отчёта выбранной задачи.");
  const report={format:"ml-explorer-task-audit",schema_version:1,task,exported_at:new Date().toISOString(),screen,
    audit_legend:{displayed:"Отображается или используется для видимого результата",conditional:"Используется при выборе модели, наличии данных или как fallback; не все вложенные значения обязательно видны",internal:"Служебное поле, участвует в логике",not_displayed:"В проверенном интерфейсе сейчас не отображается; это не разрешение на удаление",unreviewed:"Требуется дополнительная проверка"},
    audit_scope:"Исходные JSON, список моделей, размеры и текущий экран; детальная привязка полей к элементам не проверена.",
    size_note:"Размеры полей — компактный UTF-8 JSON значений без ключей/разделителей внешнего объекта; не складываются точно в размер исходного файла. ResourceTiming — фактические показатели браузера, если доступны; нули могут означать кеш или недоступный размер. Данные не удаляются.",
    scope_note:"Исходные JSON выбранной задачи; бинарные карты, изображения, датасеты и файлы моделей не включаются. Экспортируется только снимок lab.json, загруженный на странице в момент нажатия.",sources};
  const blob=new Blob([JSON.stringify(report,null,2)],{type:"application/json;charset=utf-8"});
  const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="Report.json";document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),30_000);
}
