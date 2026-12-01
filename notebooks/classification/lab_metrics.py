"""Shared report contract for classification. Arrays of observations stay in Spark.
Histogram ranking metrics are approximate (ties within bins); point metrics are exact.
"""
from pathlib import Path
from datetime import datetime, timezone
import json, math
import numpy as np

BINS = 200
EPS = 1e-15

def div(a,b):
    a,b=np.asarray(a,dtype=float),np.asarray(b,dtype=float)
    return np.divide(a,b,out=np.zeros(np.broadcast_shapes(a.shape,b.shape)),where=b!=0)

def native(x):
    if isinstance(x,dict): return {str(k):native(v) for k,v in x.items()}
    if isinstance(x,np.ndarray): return native(x.tolist())
    if isinstance(x,(tuple,list)): return [native(v) for v in x]
    if isinstance(x,(np.integer,np.bool_)): return x.item()
    if isinstance(x,(float,np.floating)): return float(x) if math.isfinite(x) else None
    return x

def write_report(root,task,report):
    path=Path(root)/'artifacts'/'classification'/task/'lab.json';path.parent.mkdir(parents=True,exist_ok=True)
    report['schema_version']=1;report['generated_at']=datetime.now(timezone.utc).isoformat()
    tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(native(report),ensure_ascii=False,allow_nan=False),encoding='utf-8');tmp.replace(path)
    print('Extended report:',path);return path

def cm_metrics(cm,ordinal=False):
    cm=np.asarray(cm,float);n=cm.sum();tp=np.diag(cm);s=cm.sum(1);pred=cm.sum(0);fp=pred-tp;fn=s-tp;tn=n-tp-fp-fn
    p,r,t=div(tp,pred),div(tp,s),div(tn,tn+fp)
    def fb(b): return div((1+b*b)*p*r,b*b*p+r)
    acc=float(div(tp.sum(),n));expected=float(div(s@pred,n*n));mcc=float(div(n*tp.sum()-s@pred,np.sqrt(max(0,(n*n-pred@pred)*(n*n-s@s)))))
    m={'accuracy':acc,'zero_one_loss':1-acc,'balanced_accuracy':float(r[s>0].mean()) if (s>0).any() else None,'mcc':mcc,'kappa':float(div(acc-expected,1-expected))}
    for key,v in [('precision',p),('recall',r),('f1',fb(1)),('f0.5',fb(.5)),('f2',fb(2)),('specificity',t)]:
        m[key+'_macro']=v.mean();m[key+'_weighted']=div(v@s,n)
    for key in ['precision','recall','f1']:m[key+'_micro']=acc
    pc=[dict(precision=p[i],recall=r[i],f1=fb(1)[i],f05=fb(.5)[i],f2=fb(2)[i],specificity=t[i],support=int(s[i]),tp=int(tp[i]),fp=int(fp[i]),fn=int(fn[i]),tn=int(tn[i])) for i in range(len(s))]
    if len(s)==2:
        i=1; m.update(dict(precision=p[i],recall=r[i],sensitivity=r[i],specificity=t[i],f1=fb(1)[i],f05=fb(.5)[i],f2=fb(2)[i],npv=div(tn[i],tn[i]+fn[i]),fpr=div(fp[i],fp[i]+tn[i]),fnr=div(fn[i],fn[i]+tp[i]),fdr=div(fp[i],fp[i]+tp[i]),forate=div(fn[i],fn[i]+tn[i]),g_mean=np.sqrt(r[i]*t[i]),youden_j=r[i]+t[i]-1,csi=div(tp[i],tp[i]+fn[i]+fp[i]),lr_plus=float(r[i]/div(fp[i],fp[i]+tn[i])) if fp[i]>0 and s[i]>0 else None,lr_minus=float(div(fn[i],fn[i]+tp[i])/t[i]) if tn[i]>0 and s[i]>0 else None))
        m.update({k:int(v[i]) for k,v in [('tp',tp),('fp',fp),('fn',fn),('tn',tn)]})
    if ordinal:
        d=np.abs(np.arange(len(s))[:,None]-np.arange(len(s))[None,:]);w=d*d;exp=np.outer(s,pred)/max(n,1);den=(w*exp).sum()
        m.update(ordinal_mae=div((d*cm).sum(),n),ordinal_rmse=np.sqrt(div((w*cm).sum(),n)),quadratic_weighted_kappa=1-(w*cm).sum()/den if den else None,within_one_accuracy=div(cm[d<=1].sum(),n))
    return native(m),native(pc)

def curve_from_hist(neg,pos):
    neg,pos=np.asarray(neg,float),np.asarray(pos,float);P=pos.sum();N=neg.sum();total=P+N
    tp=np.r_[0,np.cumsum(pos[::-1])];fp=np.r_[0,np.cumsum(neg[::-1])];fn=P-tp;tn=N-fp
    recall=div(tp,P);fpr=div(fp,N);prec=div(tp,tp+fp);prec[(tp+fp)==0]=1
    ap=float(np.sum(np.diff(recall)*prec[1:])) if P else None
    trap=lambda y,x:float(np.sum(np.diff(x)*(y[1:]+y[:-1])/2))
    pointprec=div(tp,tp+fp);spec=div(tn,N);r=recall
    mcc=div(tp*tn-fp*fn,np.sqrt((tp+fp)*(tp+fn)*(tn+fp)*(tn+fn)))
    f=lambda b:div((1+b*b)*pointprec*r,b*b*pointprec+r)
    f1,f05,f2=f(1),f(.5),f(2);rates=[];curves=[]
    for i in range(len(tp)):
        q=float(div(tp[i]+fp[i],total));lift=float(div(prec[i],div(P,total))) if q else None
        rates.append(dict(threshold=(BINS+1-i)/BINS,tp=int(tp[i]),fp=int(fp[i]),fn=int(fn[i]),tn=int(tn[i]),precision=pointprec[i],recall=r[i],specificity=spec[i],f1=f1[i],f05=f05[i],f2=f2[i],mcc=mcc[i],youden_j=r[i]+spec[i]-1,g_mean=np.sqrt(r[i]*spec[i])))
        curves.append(dict(fpr=float(fpr[i]),tpr=float(recall[i]),recall=float(recall[i]),precision=float(prec[i]),population=q,gain=float(recall[i]),lift=lift))
    hist=[dict(score=i/BINS,negative=int(neg[i]),positive=int(pos[i])) for i in range(BINS+1)]
    return {'roc_auc':trap(recall,fpr) if P and N else None,'average_precision':ap,'pr_auc_trapezoid':trap(prec,recall) if P else None,'ks':float(np.max(recall-fpr)) if P and N else None,'curves':curves,'thresholds':rates,'histogram':hist,'prevalence':float(div(P,total))}

def choose_threshold(hist, objective='mcc', costs=(25,100)):
    rows=hist['thresholds'];return max(rows,key=lambda r: (-(costs[0]*r['fp']+costs[1]*r['fn']) if objective=='cost' else r[objective],-abs(r['threshold']-.5)))['threshold']

def assemble(cm,hists,loss,brier,calibration,ordinal=False,topk=None,binary=False,threshold=None,costs=None,ref_brier=None):
    m,pc=cm_metrics(cm,ordinal); support=np.asarray(cm).sum(1);k=len(support)
    if any(int(np.sum(h[0])+np.sum(h[1]))!=int(support.sum()) for h in hists):raise ValueError('Probability histogram and confusion matrix counts differ')
    cs=[curve_from_hist(*h) for h in hists]
    for key in ('roc_auc','average_precision','pr_auc_trapezoid','ks'):
        v=[c[key] for c in cs]; valid=[i for i,x in enumerate(v) if x is not None]
        if valid:
            m[key+'_ovr_macro' if key=='roc_auc' else key+'_macro']=float(np.mean([v[i] for i in valid]));m[key+'_ovr_weighted' if key=='roc_auc' else key+'_weighted']=float(np.average([v[i] for i in valid],weights=support[valid])) if support[valid].sum() else None
        if binary: m[key]=v[1]
    micro=curve_from_hist(np.sum([h[0] for h in hists],axis=0),np.sum([h[1] for h in hists],axis=0))
    if k>2:
        for key in ('roc_auc','average_precision','pr_auc_trapezoid'):m[key+'_micro']=micro[key]
    m.update(log_loss=loss,brier_score=brier)
    n=float(support.sum())
    if n:
        a=m['accuracy'];z=1.959963984540054;den=1+z*z/n;mid=(a+z*z/(2*n))/den;half=z*math.sqrt(a*(1-a)/n+z*z/(4*n*n))/den
        m['accuracy_wilson_lo']=max(0.,mid-half);m['accuracy_wilson_hi']=min(1.,mid+half)
    if ref_brier is not None: m['brier_skill_score']=1-brier/ref_brier if ref_brier>0 else None
    cnt=sum(x['count'] for x in calibration);d=[abs(x['predicted']-x['observed']) for x in calibration]
    m.update(ece=sum(x['count']*v for x,v in zip(calibration,d))/cnt if cnt else None,mce=max(d) if d else None)
    m.update(topk or {})
    if binary:
        for frac in (.01,.05,.1,.2):
            # fractional interpolation at the tied boundary: expected random tie-break
            xs=[x['population'] for x in cs[1]['curves']];ys=[x['gain'] for x in cs[1]['curves']];rec=float(np.interp(frac,xs,ys));pr=rec*cs[1]['prevalence']/frac
            m[f'recall_at_{int(frac*100)}pct']=rec;m[f'precision_at_{int(frac*100)}pct']=pr;m[f'lift_at_{int(frac*100)}pct']=pr/cs[1]['prevalence'] if cs[1]['prevalence'] else None
        if costs:
            m['cost_per_1000']=float(div((m['fp']*costs[0]+m['fn']*costs[1])*1000,support.sum()))
    return native(dict(metrics=m,per_class=pc,confusion_matrix=np.asarray(cm,int),probability=cs,calibration=calibration,threshold=threshold))

def evaluate_numpy(y,p,pred=None,ordinal=False,threshold=None,costs=None,prior=None):
    from sklearn.metrics import roc_auc_score
    y=np.asarray(y,int).reshape(-1);p=np.asarray(p,float);k=p.shape[1];one=np.eye(k)[y];binary=k==2
    if p.shape!=(len(y),k) or not np.isfinite(p).all() or np.any(p < -1e-8) or np.any(np.abs(p.sum(1)-1)>1e-5):raise ValueError('Invalid probability matrix')
    if pred is None:pred=(p[:,1]>=threshold).astype(int) if threshold is not None else p.argmax(1)
    pred=np.asarray(pred,int).reshape(-1)
    if len(pred)!=len(y) or np.any((pred<0)|(pred>=k)):raise ValueError('Invalid predicted labels')
    cm=np.zeros((k,k),int);np.add.at(cm,(y,pred),1)
    h=[]
    for j in range(k):
        bins=np.minimum(BINS,np.floor(p[:,j]*BINS+1e-10).astype(int));h.append((np.bincount(bins[y!=j],minlength=BINS+1),np.bincount(bins[y==j],minlength=BINS+1)))
    confidence=p[:,1] if binary else p.max(1);correct=y==1 if binary else p.argmax(1)==y
    bins=np.minimum(9,(confidence*10).astype(int));cal=[dict(bin=i,predicted=float(confidence[bins==i].mean()),observed=float(correct[bins==i].mean()),count=int((bins==i).sum())) for i in range(10) if (bins==i).any()]
    brier=float(np.mean(np.sum((p-one)**2,axis=1)))/(2 if binary else 1);ref=float(np.mean(np.sum((np.asarray(prior)-one)**2,axis=1)))/(2 if binary else 1) if prior is not None else None
    top={f'top{j}_accuracy':float(np.mean((np.argsort(-p,axis=1,kind='stable')[:,:j]==y[:,None]).any(1))) for j in range(2,min(k,4))}
    out=assemble(cm,h,float(-np.log(np.clip(p[np.arange(len(y)),y],EPS,1)).mean()),brier,cal,ordinal,top,binary,threshold,costs,ref)
    if k>2 and len(np.unique(y))==k:
        for avg in ('macro','weighted'):
            out['metrics']['roc_auc_ovo_'+avg]=float(roc_auc_score(y,p,multi_class='ovo',average=avg))
    return out
