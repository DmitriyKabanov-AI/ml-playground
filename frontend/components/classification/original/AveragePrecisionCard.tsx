"use client";
import {useEffect,useState} from "react";
import {
  ScatterChart, Scatter, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceLine,
  BarChart, Bar, Cell, LabelList,
} from "@/components/classification/charts/ScenarioCharts";
import FlightPRExplorer from "../../flights/FlightPRExplorer";
import { Card } from "@/components/ui/Card";
import { SectionTitle, PALETTE } from "@/components/classification/original/reportUi";
import { BinaryModel } from "@/lib/data/reports";
import { finite, getAp, shortName, stepPoints } from "@/lib/data/binaryMetrics";

const invisibleDot = () => <g />;

/** Interactive test PR curve alongside AP ranking of all models. */
export function AveragePrecisionCard({
  models, selectedName, prevalence, eventExplorer, expectedTest,
}: { models: BinaryModel[]; selectedName: string; prevalence: number; eventExplorer?: unknown; expectedTest?: number }) {
  const trained = models.filter((m) => !m.is_baseline);
  // Local choice changes this card only. Follow an explicit change of the page model.
  const [choice,setChoice]=useState(selectedName);
  useEffect(()=>setChoice(selectedName),[selectedName]);
  const sel=models.find(m=>m.name===choice)??models.find(m=>m.name===selectedName)??models[0];
  const activeName=sel?.name??"";
  const color=sel?.is_baseline?"#94a3b8":PALETTE[Math.max(0,trained.findIndex(m=>m.name===activeName))%PALETTE.length];

  const bars = [...models]
    .sort((a, b) => Number(a.is_baseline) - Number(b.is_baseline) || getAp(b) - getAp(a))
    .map((m) => ({
      name: shortName(m.name),
      ap: getAp(m),
      baseline: m.is_baseline,
      selected: m.name === activeName,
      color: PALETTE[Math.max(0, trained.findIndex((t) => t.name === m.name)) % PALETTE.length],
    }));

  const selAp = sel ? getAp(sel) : NaN;
  const lift = finite(selAp) && prevalence > 0 ? selAp / prevalence : NaN;

  return (
    <Card>
      <SectionTitle>Average Precision (AP) — качество ранжирования на дисбалансе</SectionTitle>
      <p className="text-xs text-slate-500 mt-2 max-w-3xl leading-relaxed">
        PR-кривая показывает компромисс между полнотой обнаружения задержек (Recall) и точностью предупреждений (Precision).
        Выберите модель и наведите курсор в любую часть поля графика: по ближайшему Recall будут показаны порог score, число отобранных рейсов, FP и FN.
        FP — число ложных предупреждений и их доля среди предсказанных задержек; FN — число пропущенных задержек и их доля среди фактических задержек.
        Для индивидуальных прогнозов расчёт выполняется по всему test с шагом порога 0.001; при одинаковом Recall выбирается минимальный порог, пустые пороги исключены.
        Справа (на узком экране — ниже) — ранжирование моделей по сохранённому AP = Σ (Rₙ − Rₙ₋₁) · Pₙ. Пунктир на обоих графиках — доля фактических задержек, prevalence ({(prevalence*100).toFixed(1)}%), ориентир случайного ранжирования.
      </p>

      <div className="mt-4 grid w-full min-w-0 grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="w-full min-w-0">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-slate-500 leading-snug">Precision–Recall · test<span data-chart-download-slot=""/></p>
              <p className="mt-1 text-[11px] text-slate-500">Серая линия — prevalence {(prevalence*100).toFixed(1)}%</p>
            </div>
            <label className="flex flex-col gap-1 min-w-0 max-w-full w-full sm:w-auto">
              <span className="text-[11px] text-slate-500">Модель</span>
              <select value={activeName} onChange={e=>setChoice(e.target.value)} className="w-full min-w-0 max-w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500" aria-label="Модель PR-кривой">
                {models.map(m=><option key={m.name} value={m.name}>{m.name} · AP {finite(getAp(m))?getAp(m).toFixed(3):"—"}</option>)}
              </select>
            </label>
          </div>
          {sel&&<FlightPRExplorer raw={eventExplorer} expected={expectedTest??0} modelName={activeName} prevalence={prevalence} color={color} fallback={
            <ResponsiveContainer width="100%" height={520}>
              <ScatterChart margin={{left:0,right:12,top:8}}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2}/>
                <XAxis type="number" dataKey="x" domain={[0,1]} tick={{fontSize:11}} label={{value:"recall",position:"insideBottomRight",fontSize:10,offset:-2}}/>
                <YAxis type="number" dataKey="y" domain={[0,1]} tick={{fontSize:11}} width={34}/>
                <Tooltip contentStyle={{fontSize:12,borderRadius:12}} formatter={(v:number)=>Number(v).toFixed(3)}/>
                <ReferenceLine y={prevalence} stroke="#94a3b8" strokeDasharray="4 4"/>
                <Scatter name={activeName} data={stepPoints(sel.curves.pr.recall,sel.curves.pr.precision)} line={{stroke:color,strokeWidth:2.5}} shape={invisibleDot} fill={color} isAnimationActive={false}/>
              </ScatterChart>
            </ResponsiveContainer>
          }/>}
        </div>
        <div className="w-full min-w-0">
          <p className="text-xs text-slate-500 mb-1">
            AP по моделям (пунктир — baseline без модели, AP = prevalence)<span data-chart-download-slot="" />
          </p>
          <ResponsiveContainer width="100%" height={520}>
            <BarChart data={bars} margin={{ left: 0, right: 8, top: 18 }}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
              <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} />
              <YAxis
                domain={[0, (max: number) => Math.min(1, Math.ceil(max * 1.2 * 20) / 20)]}
                tick={{ fontSize: 11 }}
                width={34}
              />
              <Tooltip contentStyle={{ fontSize: 12, borderRadius: 12 }} formatter={(v: number) => Number(v).toFixed(4)} />
              <ReferenceLine y={prevalence} stroke="#94a3b8" strokeDasharray="4 4" />
              <Bar dataKey="ap" name="AP" radius={[6, 6, 0, 0]}>
                {bars.map((b) => (
                  <Cell
                    key={b.name}
                    fill={b.baseline ? "#94a3b8" : b.color}
                    fillOpacity={b.selected ? 1 : 0.55}
                    stroke={b.selected ? "#6366f1" : "none"}
                    strokeWidth={b.selected ? 2 : 0}
                  />
                ))}
                <LabelList
                  dataKey="ap"
                  position="top"
                  fontSize={10}
                  formatter={(v: number) => (finite(v) ? v.toFixed(3) : "")}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <p className="text-[11px] text-slate-500 mt-3">
        {sel ? (
          <>
            <b>{sel.name}</b>: AP {finite(selAp) ? selAp.toFixed(4) : "—"}
            {finite(lift) && <> — <b className="font-mono">{lift.toFixed(2)}×</b> случайного уровня (prevalence)</>}.
          </>
        ) : null}{" "}
        Чем выше AP, тем раньше в списке по убыванию риска идут реальные задержки.
      </p>
    </Card>
  );
}
