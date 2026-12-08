"use client";
import { useState } from "react";
import { useAppStore } from "@/lib/store";
import {
  XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceLine,
  BarChart, Bar, Cell, LabelList,
} from "@/components/classification/charts/ScenarioCharts";
import type { EChartsOption } from "echarts";
import { EChart } from "@/components/classification/charts/EChart";
import { LazyPlot } from "@/components/classification/charts/LazyPlot";
import { axis, base } from "@/components/classification/charts/options";
import { Card } from "@/components/ui/Card";
import { SectionTitle, PALETTE } from "@/components/classification/original/reportUi";
import { BinaryModel } from "@/lib/data/reports";
import {
  brierNoSkill, brierSkill, finite, getBrier, getCalibration, shortName,
} from "@/lib/data/binaryMetrics";

type CalibrationPoint = { x: number; y: number; n: number };
type CalibrationSeries = { name: string; legend: string; color: string; points: CalibrationPoint[] };

// Show observed values from actual nonempty bins, never interpolated probabilities.
function nearestPoint(points: CalibrationPoint[], x: number) {
  return points.reduce((best, point) => Math.abs(point.x - x) < Math.abs(best.x - x) ? point : best, points[0]);
}

// Escape report-provided labels before rendering the HTML tooltip.
function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch] ?? ch));
}

function calibrationOption(curves: CalibrationSeries[], selectedName: string, dark: boolean): EChartsOption {
  const surface = dark ? "#12131c" : "#ffffff";
  const text = dark ? "#e2e8f0" : "#1e293b";
  const muted = dark ? "#94a3b8" : "#64748b";
  const border = dark ? "#303342" : "#e2e8f0";
  return {
    ...base,
    grid: { left: 10, right: 18, top: 26, bottom: 55, containLabel: true },
    legend: { type: "scroll", bottom: 0, left: "center", data: curves.map(c => c.legend), selectedMode: false, textStyle: { fontSize: 10 } },
    xAxis: { ...axis, type: "value", min: 0, max: 1, name: "Предсказано", nameLocation: "middle", nameGap: 27,
      axisPointer: { show: true, snap: true, label: { show: false } } },
    yAxis: { ...axis, type: "value", min: 0, max: 1, name: "Фактически", nameGap: 12, axisPointer: { show: false } },
    tooltip: {
      trigger: "axis", triggerOn: "mousemove|click", confine: true, renderMode: "html", transitionDuration: 0,
      backgroundColor: surface, borderColor: border, borderWidth: 1, padding: 10,
      textStyle: { color: text, fontSize: 11, fontFamily: "Inter, system-ui, sans-serif" },
      extraCssText: `border-radius:12px;box-shadow:0 12px 30px ${dark ? "rgba(0,0,0,.4)" : "rgba(15,23,42,.14)"};white-space:normal;`,
      axisPointer: { axis: "x", type: "line", snap: true, label: { show: false }, lineStyle: { color: "#818cf8", type: "dashed", width: 1 } },
      formatter: (params: unknown) => {
        const p = (Array.isArray(params) ? params[0] : params) as { axisValue?: number | string; value?: unknown } | undefined;
        const x = Number(p?.axisValue ?? (Array.isArray(p?.value) ? p.value[0] : NaN));
        if (!Number.isFinite(x)) return "";
        const pct = (v: number) => (v * 100).toFixed(2) + "%";
        if (!curves.length) return "";
        return `<div style="font:11px/1.45 Inter,system-ui,sans-serif;width:230px;max-width:100%;color:${text}">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <span style="color:${muted};font-size:10px">Вероятность по оси</span>
            <b style="font-size:14px;font-variant-numeric:tabular-nums">${pct(x)}</b>
          </div>
          <div style="margin:4px 0 8px;font-size:10px;color:${muted}">Ближайшие непустые интервалы · test</div>
          ${curves.map(c => {
            const point = nearestPoint(c.points, x);
            return `<div style="border-top:1px solid ${border};padding:7px 0 3px">
              <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px;font-weight:600;overflow-wrap:anywhere"><span style="width:8px;height:8px;border-radius:50%;background:${c.color};flex-shrink:0"></span>${escapeHtml(c.legend)}</div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-variant-numeric:tabular-nums">
                <div><div style="font-size:10px;color:${muted}">Предсказано</div><b>${pct(point.x)}</b></div>
                <div><div style="font-size:10px;color:${muted}">Фактически</div><b style="color:${dark ? "#a5b4fc" : "#4f46e5"}">${pct(point.y)}</b></div>
              </div>
            </div>`;
          }).join("")}
        </div>`;
      },
    },
    series: [
      { type: "line", name: "Идеальная калибровка", data: [[0, 0], [1, 1]], showSymbol: false, silent: true,
        tooltip: { show: false }, lineStyle: { color: "#94a3b8", type: "dashed", width: 1.4 }, itemStyle: { color: "#94a3b8" } },
      ...curves.map(c => ({
        type: "line" as const, name: c.legend, data: c.points.map(p => [p.x, p.y]), showSymbol: true,
        symbol: "circle", symbolSize: 5, clip: false, connectNulls: false, smooth: false,
        lineStyle: { color: c.color, width: c.name === selectedName ? 2.8 : 1.8 }, itemStyle: { color: c.color },
        z: c.name === selectedName ? 4 : 3,
      })),
    ],
  };
}

/**
 * Brier Score = средний квадрат ошибки вероятности (p − y)²; ниже — лучше.
 * Слева — диаграммы калибровки обученных моделей, справа — Brier против ориентира p(1−p).
 */
export function BrierScoreCard({
  models, selectedName, prevalence,
}: { models: BinaryModel[]; selectedName: string; prevalence: number }) {
  const theme = useAppStore(s => s.theme);
  const [hiddenModels, setHiddenModels] = useState<string[]>([]);
  const trained = models.filter((m) => !m.is_baseline);
  const ref = brierNoSkill(prevalence);

  const bars = [...models]
    .filter((m) => finite(getBrier(m)))
    .sort((a, b) => Number(a.is_baseline) - Number(b.is_baseline) || getBrier(a) - getBrier(b))
    .map((m) => ({
      name: shortName(m.name),
      brier: getBrier(m),
      baseline: m.is_baseline,
      selected: m.name === selectedName,
      color: PALETTE[Math.max(0, trained.findIndex((t) => t.name === m.name)) % PALETTE.length],
    }));

  const sel = models.find((m) => m.name === selectedName);
  const selBrier = sel ? getBrier(sel) : NaN;
  const bss = brierSkill(selBrier, prevalence);
  const curves: CalibrationSeries[] = trained.flatMap(m => {
    const cal = getCalibration(m);
    if (!cal) return [];
    const points = cal.mean_pred.map((x, i) => ({ x, y: cal.obs_rate[i], n: cal.n[i] }))
      .filter(p => finite(p.x) && finite(p.y) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 && finite(p.n) && p.n > 0)
      .sort((a, b) => a.x - b.x);
    if (!points.length) return [];
    return [{ name: m.name, legend: shortName(m.name),
      color: PALETTE[Math.max(0, trained.findIndex(t => t.name === m.name)) % PALETTE.length], points }];
  });
  const visibleCurves = curves.filter(c => !hiddenModels.includes(c.name));
  const missingCalibration = trained.filter(m => !curves.some(c => c.name === m.name)).map(m => m.name);

  if (!bars.length) {
    return (
      <Card>
        <SectionTitle>Brier Score — качество вероятностей</SectionTitle>
        <p className="text-sm text-slate-500 mt-3">
          В report.json нет поля <code>brier</code>. Перезапустите ноутбук 02_flight_delays_cost — он сохранит Brier Score и
          диаграмму калибровки.
        </p>
      </Card>
    );
  }

  return (
    <Card>
      <SectionTitle>Brier Score — качество вероятностей</SectionTitle>
      <p className="text-xs text-slate-500 mt-2 max-w-3xl leading-relaxed">
        Brier = среднее (p − y)², где p — предсказанная вероятность задержки, y — факт (0/1). Метрика не зависит от порога и
        штрафует и плохое ранжирование, и плохую калибровку. Ориентир — предиктор, всегда выдающий prevalence: Brier = p(1−p) ={" "}
        <b className="font-mono">{ref.toFixed(4)}</b>. Меньше — лучше.
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-4">
        <div className="min-w-0 w-full">
          <p className="text-xs text-slate-500 mb-1">
            Калибровка · обученные модели (пунктир — идеальная калибровка)<span data-chart-download-slot="" />
          </p>
          {curves.length ? (
            <>
              <div className="mt-2 flex flex-wrap items-center gap-1.5" role="group" aria-label="Модели диаграммы калибровки">
                {curves.map(c => {
                  const active = !hiddenModels.includes(c.name);
                  return <button key={c.name} type="button" aria-pressed={active}
                    title={`${active ? "Скрыть" : "Показать"} ${c.name}`}
                    onClick={() => setHiddenModels(prev => prev.includes(c.name) ? prev.filter(name => name !== c.name) : [...prev, c.name])}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500 ${active ? "border-primary-500/40 bg-primary-500/10 text-slate-800 dark:text-slate-100" : "border-border text-slate-500 hover:bg-slate-500/10"}`}>
                    <span className={`h-2 w-2 shrink-0 rounded-full ${active ? "" : "opacity-40"}`} style={{ backgroundColor: c.color }} aria-hidden="true" />
                    {c.legend}
                  </button>;
                })}
                <button type="button" onClick={() => setHiddenModels([])} disabled={visibleCurves.length === curves.length}
                  className="rounded-lg px-2 py-1.5 text-[11px] text-primary-500 hover:bg-primary-500/10 disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500">Все</button>
                <button type="button" onClick={() => setHiddenModels(curves.map(c => c.name))} disabled={!visibleCurves.length}
                  className="rounded-lg px-2 py-1.5 text-[11px] text-slate-500 hover:bg-slate-500/10 disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500">Скрыть все</button>
              </div>
              <LazyPlot height={300} render={() => <EChart height={300} option={calibrationOption(visibleCurves, selectedName, theme === "dark")} label="Калибровка выбранных моделей на test" />} />
              {!visibleCurves.length && <p className="text-[11px] text-slate-500 mt-1">Выберите хотя бы одну модель для сравнения.</p>}
            </>
          ) : (
            <p className="text-sm text-slate-500 mt-6">В report.json нет данных калибровки.</p>
          )}
          {missingCalibration.length > 0 && <p className="text-[11px] text-slate-500 mt-2">Нет данных калибровки: {missingCalibration.join(", ")}.</p>}
        </div>
        <div className="min-w-0 w-full">
          <p className="text-xs text-slate-500 mb-1">Brier по моделям (серая линия — ориентир p(1−p))<span data-chart-download-slot="" /></p>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={bars} margin={{ left: 0, right: 8, top: 18 }}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
              <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} />
              <YAxis
                domain={[0, (max: number) => Math.max(Math.ceil(max * 1.15 * 20) / 20, ref * 1.2)]}
                tick={{ fontSize: 11 }}
                width={40}
                tickFormatter={(v: number) => v.toFixed(2)}
              />
              <Tooltip contentStyle={{ fontSize: 12, borderRadius: 12 }} formatter={(v: number) => Number(v).toFixed(4)} />
              <ReferenceLine
                y={ref}
                stroke="#94a3b8"
                strokeDasharray="4 4"
                label={{ value: "no-skill", fontSize: 10, fill: "#94a3b8", position: "insideTopRight" }}
              />
              <Bar dataKey="brier" name="Brier" radius={[6, 6, 0, 0]}>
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
                  dataKey="brier"
                  position="top"
                  fontSize={10}
                  formatter={(v: number) => (finite(v) ? v.toFixed(4) : "")}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <p className="text-[11px] text-slate-500 mt-3">
        {sel && finite(selBrier) ? (
          <>
            <b>{sel.name}</b>: Brier <b className="font-mono">{selBrier.toFixed(4)}</b>
            {finite(bss) && (
              <>
                {" "}· Brier Skill Score <b className="font-mono">{bss.toFixed(3)}</b>{" "}
                ({bss > 0 ? "лучше" : "хуже"} ориентира p(1−p))
              </>
            )}
            .{" "}
          </>
        ) : null}
        Калибровка строится по 10 равным интервалам score на тестовой выборке. Выбирайте обученные модели над графиком; baseline оставлены только в сравнении Brier. При наведении в любой части поля графика показаны предсказанная и фактическая доли задержек ближайших непустых интервалов включённых моделей (без интерполяции).
      </p>
    </Card>
  );
}
