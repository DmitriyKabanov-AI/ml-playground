// Isolated lazy chunk: only the required Apache ECharts modules are registered.
import * as echarts from "echarts/core";
import { LineChart, BarChart, ScatterChart, RadarChart, CustomChart, HeatmapChart } from "echarts/charts";
import { GridComponent, TooltipComponent, LegendComponent, ToolboxComponent, MarkLineComponent, MarkPointComponent, AriaComponent, RadarComponent, VisualMapComponent, DataZoomComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
echarts.use([LineChart,BarChart,ScatterChart,RadarChart,CustomChart,HeatmapChart,GridComponent,TooltipComponent,LegendComponent,ToolboxComponent,MarkLineComponent,MarkPointComponent,AriaComponent,RadarComponent,VisualMapComponent,DataZoomComponent,CanvasRenderer]);
export const init=echarts.init;
