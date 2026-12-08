"use client";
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
type CalibrationSeries = { name: string; legend: string; color: string; baseline: boolean; symbol: string; points: CalibrationPoint[] };

// Show observed values from actual nonempty bins, never interpolated probabilities.
function nearestPoint(points: CalibrationPoint[], x: number) {
  return points.reduce((best, point) => Math.abs(point.x - x) < Math.abs(best.x - x) ? point : best, points[0]);
}

function calibrationOption(curves: CalibrationSeries[], selectedName: string): EChartsOption {
  return {
    ...base,
    grid: { left: 10, right: 18, top: 26, bottom: 55, containLabel: true },
    legend: { type: "scroll", bottom: 0, left: "center", data: curves.map(c => c.legend), selectedMode: false, textStyle: { fontSize: 10 } },
    xAxis: { ...axis, type: "value", min: 0, max: 1, name: "Предсказано", nameLocation: "middle", nameGap: 27,
      axisPointer: { show: true, snap: true, label: { show: false } } },
    yAxis: { ...axis, type: "value", min: 0, max: 1, name: "Фактически", nameGap: 12, axisPointer: { show: false } },
    tooltip: {
      trigger: "axis", triggerOn: "mousemove|click", confine: true, renderMode: "richText", transitionDuration: 0,
      axisPointer: { axis: "x", type: "line", snap: true, label: { show: false }, lineStyle: { color: "#818cf8", type: "dashed", width: 1 } },
      formatter: (params: unknown) => {
        const p = (Array.isArray(params) ? params[0] : params) as { axisValue?: number | string; value?: unknown } | undefined;
        const x = Number(p?.axisValue ?? (Array.isArray(p?.value) ? p.value[0] : NaN));
        if (!Number.isFinite(x)) return "";
        const pct = (v: number) => (v * 100).toFixed(2) + "%";
        return [
          `Вероятность по оси: ${pct(x)}`,
          "Ближайшие непустые интервалы каждой модели",
          ...curves.map(c => {
            const point = nearestPoint(c.points, x);
            return `${c.legend}\nПредсказано: ${pct(point.x)} · Фактически: ${pct(point.y)}`;
          }),
        ].join("\n");
      },
    },
    series: [
      { type: "line", name: "Идеальная калибровка", data: [[0, 0], [1, 1]], showSymbol: false, silent: true,
        tooltip: { show: false }, lineStyle: { color: "#94a3b8", type: "dashed", width: 1.4 }, itemStyle: { color: "#94a3b8" } },
      ...curves.map(c => ({
        type: "line" as const, name: c.legend, data: c.points.map(p => [p.x, p.y]), showSymbol: true,
        symbol: c.symbol, symbolSize: c.baseline ? 9 : 5, clip: false, connectNulls: false, smooth: false,
        lineStyle: { color: c.color, width: c.name === selectedName ? 2.8 : 1.8 }, itemStyle: { color: c.color },
        z: c.name === selectedName ? 4 : 3,
      })),
    ],
  };
}

/**
 * Brier Score = средний квадрат ошибки вероятности (p − y)²; ниже — лучше.
 * Слева — диаграммы калибровки всех моделей, справа — Brier против ориентира p(1−p).
 */
export function BrierScoreCard({
  models, selectedName, prevalence,
}: { models: BinaryModel[]; selectedName: string; prevalence: number }) {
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
  const baselines = models.filter(m => m.is_baseline);
  const curves: CalibrationSeries[] = models.flatMap(m => {
    const cal = getCalibration(m);
    if (!cal) return [];
    const points = cal.mean_pred.map((x, i) => ({ x, y: cal.obs_rate[i], n: cal.n[i] }))
      .filter(p => finite(p.x) && finite(p.y) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 && finite(p.n) && p.n > 0)
      .sort((a, b) => a.x - b.x);
    if (!points.length) return [];
    const baselineIndex = baselines.findIndex(b => b.name === m.name);
    return [{ name: m.name, legend: shortName(m.name), baseline: Boolean(m.is_baseline),
      color: m.is_baseline ? ["#94a3b8", "#e879f9"][baselineIndex % 2] : PALETTE[Math.max(0, trained.findIndex(t => t.name === m.name)) % PALETTE.length],
      symbol: m.is_baseline ? (baselineIndex % 2 === 0 ? "diamond" : "triangle") : "circle", points }];
  });
  const missingCalibration = models.filter(m => !curves.some(c => c.name === m.name)).map(m => m.name);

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
            Калибровка · все модели (пунктир — идеальная калибровка)<span data-chart-download-slot="" />
          </p>
          {curves.length ? (
            <LazyPlot height={300} render={() => <EChart height={300} option={calibrationOption(curves, selectedName)} label="Калибровка всех моделей на test" />} />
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
        Калибровка строится по 10 равным интервалам score на тестовой выборке; константные baseline отображаются отдельными точками. При наведении в любой части поля графика показаны предсказанная и фактическая доли задержек ближайших непустых интервалов каждой модели (без интерполяции).
      </p>
    </Card>
  );
}
