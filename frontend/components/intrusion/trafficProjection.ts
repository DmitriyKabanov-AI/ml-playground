import {emptyCounts,matchesOutcome,normalize,outcome,scoreAt,colorFor,type Events,type FeatureScale,type Score,type ColorMode,type Counts} from "../classification/explorers/EventExplorerMath";
export type Cloud={positions:Float32Array;colors:Uint8Array;ids:Uint32Array};
export type ProjectionRequest={axes:number[];ranges:number[][];family:number;filter:string;mode:ColorMode;k:number};
export type Projection={cloud:Cloud;radar:Float32Array;rare:Uint8Array;counts:Counts;visibleCounts:Counts;familyCounts:number[][]};
// Compute every held-out row. Outcome visibility is deliberately not a metric denominator.
export function projectTraffic(data:Events,scores:Score,q:ProjectionRequest):Projection{
 const m=data.manifest,cols=m.columns.length,rows=data.rows,scales=m.feature_scales!,n=m.count;
 const ids=new Uint32Array(n),positions=new Float32Array(n*3),radar=new Float32Array(n*2),rare=new Uint8Array(n),colors=new Uint8Array(n*4),counts=emptyCounts(),visibleCounts=emptyCounts(),familyCounts=Array.from({length:m.families!.length},()=>[0,0,0,0]);
 let j=0;const [ax,ay,az]=q.axes,rr=q.ranges;
 const nrm=(i:number,f:number)=>normalize(rows[i*cols+2+f],scales[f]);
 const colorsCache=new Map<string,number[]>();
 for(let i=0;i<n;i++){
  const o=i*cols,y=rows[o],f=rows[o+1];if(q.family>=0&&q.family!==f)continue;
  const x=nrm(i,ax),yy=nrm(i,ay),z=nrm(i,az);
  if(x<rr[0][0]||x>rr[0][1]||yy<rr[1][0]||yy>rr[1][1]||z<rr[2][0]||z>rr[2][1])continue;
  const s=scoreAt(scores,i),res=outcome(y,s,q.k,m.bins);counts[res]++;const fi=familyCounts[f];if(fi){fi[0]++;fi[1]+=y;fi[2]+=Number(res==="tp"||res==="fp");fi[3]+=Number(res==="fn"||res==="fp");}
  if(!matchesOutcome(y,res,q.filter))continue;
  visibleCounts[res]++;ids[j]=i;rare[j]=y;positions[j*3]=x*2-1;positions[j*3+1]=yy*2-1;positions[j*3+2]=z*2-1;
  // Polar angle is derived from two normalized features (not a physical network location).
  const angle=Math.atan2(yy-.5,x-.5),r=1-s;radar[j*2]=r*Math.cos(angle);radar[j*2+1]=r*Math.sin(angle);
  const color=colorFor(y,s,q.k,q.mode,m.bins);let rgb=colorsCache.get(color);if(!rgb){rgb=[parseInt(color.slice(1,3),16),parseInt(color.slice(3,5),16),parseInt(color.slice(5,7),16)];colorsCache.set(color,rgb)}
  colors.set([rgb[0],rgb[1],rgb[2],255],j*4);j++;
 }
 return {cloud:{ids:ids.slice(0,j),positions:positions.slice(0,j*3),colors:colors.slice(0,j*4)},radar:radar.slice(0,j*2),rare:rare.slice(0,j),counts,visibleCounts,familyCounts};
}
