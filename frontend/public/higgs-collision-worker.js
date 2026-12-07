/* HIGGS v1: little-endian records, 28 float32 features + 3 float64 scores + uint32 label + padding. */
let buffer, view, features, scores, labels, manifest, domains;
const STRIDE=144, BINS=72;
const feature=(i,j)=>features[i*36+j];
const score=(i,j)=>scores[i*18+14+j];
const label=i=>labels[i*36+34];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function axis(v,d){return d.b===d.a?0:2*(Math.asinh((v-d.mid)/d.scale)-d.a)/(d.b-d.a)-1;}
function bounds(j){
  const values=[]; const step=Math.max(1,Math.floor(manifest.count/8192));
  for(let i=0;i<manifest.count;i+=step)values.push(feature(i,j));
  values.sort((a,b)=>a-b);const q=p=>values[Math.floor((values.length-1)*p)];
  const [lo,hi]=manifest.bounds[j],mid=q(.5),scale=Math.max((q(.9)-q(.1))/2,(hi-lo)*1e-6,1e-8);
  return {lo,hi,mid,scale,a:Math.asinh((lo-mid)/scale),b:Math.asinh((hi-mid)/scale)};
}
function selection(q){
 const {model,cut,mode,filter,axes,scan,lo,hi,region}=q;
 const n=manifest.count, pos=new Float32Array(n*3), colors=new Uint8Array(n*4), ids=new Uint32Array(n);
 const histogram=new Uint32Array(BINS*4), massHist=new Uint32Array(7*BINS*4), cm=[0,0,0,0];
 const d=domains[scan], a=axes.map(j=>domains[j]); let visible=0, ambiguous=0;
 const palette=[[56,189,248],[251,191,36],[16,185,129],[244,63,94],[192,132,252]];
 for(let i=0;i<n;i++){
   const y=label(i),s=score(i,model),p=Number(s>=cut),v=feature(i,scan);
   const bin=clamp(Math.floor((v-d.lo)/(d.hi-d.lo||1)*BINS),0,BINS-1);
   histogram[bin*4+y]++; if(p)histogram[bin*4+2+y]++;
   if(v<lo||v>hi||region.some(r=>feature(i,r.feature)<r.lo||feature(i,r.feature)>r.hi))continue;
   for(let j=21;j<28;j++){const h=domains[j],b=clamp(Math.floor((feature(i,j)-h.lo)/(h.hi-h.lo||1)*BINS),0,BINS-1);const k=((j-21)*BINS+b)*4;massHist[k+y]++;if(p)massHist[k+2+y]++;}
   cm[y*2+p]++;if(Math.max(s,1-s)<.6)ambiguous++;
   if(filter==='signal'&&y!==1||filter==='background'&&y!==0||filter==='selected'&&!p||filter==='errors'&&p===y||filter==='fp'&&(y!==0||p!==1)||filter==='fn'&&(y!==1||p!==0)||filter==='ambiguous'&&Math.max(s,1-s)>=.6)continue;
   ids[visible]=i;for(let j=0;j<3;j++)pos[visible*3+j]=axis(feature(i,axes[j]),a[j]);
   let c=palette[mode==='actual'?y:mode==='predicted'?p:mode==='errors'?(y===p?2:p?3:4):0];
   if(mode==='score')c=[Math.round(56+195*s),Math.round(189+2*s),Math.round(248-212*s)];
   colors.set([c[0],c[1],c[2],255],visible*4);visible++;
 }
 const p=visible===n?pos:pos.slice(0,visible*3),c=visible===n?colors:colors.slice(0,visible*4),i=visible===n?ids:ids.slice(0,visible);
 postMessage({type:'result',id:q.id,positions:p,colors:c,ids:i,cm,ambiguous,histogram,massHist,axes:a,axesIndices:axes,scan,mode,cut,scanDomain:d},[p.buffer,c.buffer,i.buffer,histogram.buffer,massHist.buffer]);
}
self.onmessage=async({data:q})=>{
 try{
  if(q.type==='load'){
   manifest=q.manifest;buffer=new ArrayBuffer(manifest.count*STRIDE);view=new Uint8Array(buffer);let offset=0;
   for(const f of manifest.files){
    const r=await fetch(q.base+'/'+f.file);if(!r.ok)throw Error('HTTP '+r.status+' · '+f.file);
    const b=await r.arrayBuffer();if(b.byteLength!==f.count*STRIDE)throw Error('Размер файла не совпадает: '+f.file);
    view.set(new Uint8Array(b),offset);offset+=b.byteLength;postMessage({type:'progress',done:offset,total:buffer.byteLength});
   }
   if(offset!==buffer.byteLength)throw Error('Неполный экспорт');
   if(new Uint8Array(new Uint32Array([1]).buffer)[0]!==1)throw Error('Требуется little-endian browser');
   features=new Float32Array(buffer);scores=new Float64Array(buffer);labels=new Uint32Array(buffer);
   const counts=[0,0];for(let i=0;i<manifest.count;i++){
    const y=label(i);if(y>1)throw Error('Неверный label');counts[y]++;
    for(let j=0;j<28;j++)if(!Number.isFinite(feature(i,j)))throw Error('Неверный признак');
    for(let j=0;j<3;j++){const s=score(i,j);if(!(s>=0&&s<=1))throw Error('Неверный score');}
   }
   if(counts.some((v,i)=>v!==q.counts[i]))throw Error('Распределение классов не совпадает с lab.json');
   domains=manifest.bounds.map((_,j)=>bounds(j));postMessage({type:'ready',domains});
  }else if(q.type==='query'&&domains)selection(q);
  else if(q.type==='event'&&domains&&Number.isInteger(q.index)&&q.index>=0&&q.index<manifest.count){
   postMessage({type:'event',index:q.index,values:Array.from({length:28},(_,j)=>feature(q.index,j)),scores:Array.from({length:3},(_,j)=>score(q.index,j)),label:label(q.index)});
  }
 }catch(e){postMessage({type:'error',message:String(e.message||e)});}
};
