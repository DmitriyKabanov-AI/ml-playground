"""Distributed extension for existing numeric tasks and new text tasks (Spark 3.5).
No raw dataset collected to driver. Only aggregate counts, curves and small diagnostics.
"""
import os,time,math
import numpy as np
from lab_metrics import BINS,EPS,div,cm_metrics,curve_from_hist,choose_threshold,assemble,write_report,native

def count_classes(df,k):
    out=np.zeros(k,int)
    for r in df.groupBy('label').count().collect():out[int(r.label)]=r['count']
    return out

def probabilities(model,df):
    from pyspark.ml.functions import vector_to_array
    from pyspark.sql import functions as F
    return model.transform(df).select(F.col('label').cast('int').alias('label'),vector_to_array('probability').alias('p'))

def histogram(sc,k):
    from pyspark.sql import functions as F
    h=[(np.zeros(BINS+1,int),np.zeros(BINS+1,int)) for _ in range(k)]
    rows=(sc.select('label',F.posexplode('p').alias('j','score')).withColumn('bin',F.least(F.lit(BINS),F.floor(F.col('score')*BINS+1e-10)).cast('int')).withColumn('pos',(F.col('label')==F.col('j')).cast('int')).groupBy('j','bin','pos').count().collect())
    for r in rows:
        if r.bin is None or r.bin<0 or r.bin>BINS or r.j>=k:raise ValueError('Invalid score or class index')
        h[r.j][r.pos][r.bin]=r['count']
    return h

def ovo_auc(sc,k):
    from pyspark.sql import functions as F
    from itertools import combinations
    hist=np.zeros((k,k,BINS+1),dtype=np.int64)
    rows=(sc.select('label',F.posexplode('p').alias('j','score')).withColumn('bin',F.least(F.lit(BINS),F.floor(F.col('score')*BINS+1e-10)).cast('int')).groupBy('j','label','bin').count().collect())
    for r in rows:hist[r.j,int(r.label),r.bin]=r['count']
    def auc(neg,pos):
        n,p=neg.sum(),pos.sum()
        return float(np.sum(pos*(np.cumsum(neg)-neg*.5))/(n*p)) if n and p else None
    a=[];weights=[]
    for i,j in combinations(range(k),2):
        ai=auc(hist[i,j],hist[i,i]);aj=auc(hist[j,i],hist[j,j])
        if ai is not None and aj is not None:a.append((ai+aj)/2);weights.append(int(hist[i,j].sum()+hist[i,i].sum()))
    return {'roc_auc_ovo_macro':float(np.mean(a)) if a else None,'roc_auc_ovo_weighted':float(np.average(a,weights=weights)) if a else None}

def evaluate(sc,k,prior,ordinal=False,threshold=None,costs=None,h=None):
    from pyspark.sql import functions as F
    h=histogram(sc,k) if h is None else h
    if threshold is not None:sc=sc.withColumn('prediction',(F.col('p')[1]>=F.lit(threshold)).cast('int'))
    else:sc=sc.withColumn('prediction',F.expr('cast(array_position(p, array_max(p))-1 as int)'))
    cm=np.zeros((k,k),int)
    for r in sc.groupBy('label','prediction').count().collect():cm[int(r.label),int(r.prediction)]=r['count']
    # probability losses aggregated exactly; multiclass Brier is unscaled sum over classes
    sc=sc.withColumn('true_p',F.expr('element_at(p, label + 1)')).withColumn('conf',F.col('p')[1] if k==2 else F.array_max('p')).withColumn('observed',(F.col('label')==1).cast('double') if k==2 else (F.col('prediction')==F.col('label')).cast('double'))
    brier=F.expr('aggregate(p, cast(0 as double), (acc,x) -> acc + x*x)')-2*F.col('true_p')+1
    ref=F.lit(float(np.sum(np.asarray(prior)**2)+1))-2*F.element_at(F.array(*[F.lit(float(x)) for x in prior]),F.col('label')+1)
    top=[]
    for j in range(2,min(k,4)):
        # deterministic tie break: lower label wins
        rank=F.expr('size(filter(sequence(0, size(p)-1), i -> p[i] > true_p OR (p[i] = true_p AND i < label)))')
        top.append(F.avg((rank<j).cast('double')).alias(f'top{j}_accuracy'))
    m=sc.agg(F.avg(-F.log(F.greatest(F.lit(EPS),F.col('true_p')))).alias('loss'),F.avg(brier/(2 if k==2 else 1)).alias('brier'),F.avg(ref/(2 if k==2 else 1)).alias('ref'),*top).first().asDict()
    cal=(sc.withColumn('bin',F.least(F.lit(9),F.floor(F.col('conf')*10)).cast('int')).groupBy('bin').agg(F.avg('conf').alias('predicted'),F.avg('observed').alias('observed'),F.count('*').alias('count')).orderBy('bin').collect())
    loss,bri,ref=m.pop('loss'),m.pop('brier'),m.pop('ref')
    if k>2:m.update(ovo_auc(sc,k))
    return assemble(cm,h,loss,bri,[r.asDict() for r in cal],ordinal,m if k>2 else None,k==2,threshold,costs,ref)

def eval_model(name,score,train,val,test,k,prior,objective='f1_macro',costs=None,ordinal=False,seconds=None,train_rows=None,importance=None,note=''):
    from pyspark import StorageLevel
    v=score(val).persist(StorageLevel.MEMORY_AND_DISK)
    try:
        vh=histogram(v,k);thr=choose_threshold(curve_from_hist(*vh[1]),'cost' if costs else 'mcc',costs or (25,100)) if k==2 else None
        ev=evaluate(v,k,prior,ordinal,thr,costs,vh)
    finally:v.unpersist()
    st=time.perf_counter();t=score(test).persist(StorageLevel.MEMORY_AND_DISK)
    try:
        n=t.count(); infer=time.perf_counter()-st
        et=evaluate(t,k,prior,ordinal,thr,costs)
    finally:t.unpersist()
    return dict(name=name,validation=ev,test=et,train_seconds=seconds,train_rows=train_rows,inference_seconds=infer,inference_rows=n,feature_importance=importance or [],note=note)

def ordinal_fit(train,feature_col,k):
    """K-1 binary LR models estimate P(y>j); enforce decreasing CDF by cumulative min."""
    from pyspark.ml.classification import LogisticRegression
    from pyspark.sql import functions as F
    ms=[]
    for j in range(k-1):
        model=LogisticRegression(featuresCol=feature_col,labelCol='binary_label',probabilityCol=f'ord_p{j}',rawPredictionCol=f'ord_r{j}',predictionCol=f'ord_y{j}',maxIter=35,regParam=.001).fit(train.withColumn('binary_label',(F.col('label')>j).cast('double')));ms.append(model)
    return ms

def ordinal_score(ms,df):
    from pyspark.sql import functions as F
    from pyspark.ml.functions import vector_to_array
    for j,m in enumerate(ms):df=m.transform(df).withColumn(f'q{j}',vector_to_array(f'ord_p{j}')[1]).drop(f'ord_p{j}',f'ord_r{j}',f'ord_y{j}')
    qs=[F.least(*[F.col(f'q{i}') for i in range(j+1)]) if j else F.col('q0') for j in range(len(ms))]
    return df.select(F.col('label').cast('int').alias('label'),F.array(F.lit(1.)-qs[0],*[qs[i]-qs[i+1] for i in range(len(qs)-1)],qs[-1]).alias('p'))

def constant_score(df,prior):
    from pyspark.sql import functions as F
    return df.select(F.col('label').cast('int').alias('label'),F.array(*[F.lit(float(x)) for x in prior]).alias('p'))

def importance_of(m,names):
    try:values=m.featureImportances.toArray()
    except AttributeError:
        try:values=np.abs(m.coefficientMatrix.toArray()).mean(0)
        except AttributeError:return []
    if len(names)!=len(values):names=[f'feature_{i}' for i in range(len(values))]
    return sorted([dict(name=n,value=float(v)) for n,v in zip(names,values)],key=lambda x:-x['value'])[:25]

def run_tabular(root,task,train,val,test,classes,existing,feature_names=None,costs=None,ordinal=False,seed=42,source='',split_note=''):
    from pyspark.sql import functions as F
    from pyspark.ml.classification import DecisionTreeClassifier,LogisticRegression,RandomForestClassifier,GBTClassifier,NaiveBayes
    from pyspark import StorageLevel
    k=len(classes);tr=count_classes(train,k);va=count_classes(val,k);te=count_classes(test,k);prior=tr/tr.sum();objective='cost_per_1000' if costs else 'mcc' if k==2 else 'f1_macro';rows=[];fail=[]
    feature_names=feature_names or {}; n=int(tr.sum()); cap=int(os.getenv('LAB_TREE_TRAIN_CAP','500000'))
    capped=train.sample(False,min(1.,cap/n),seed).persist(StorageLevel.MEMORY_AND_DISK);nc=capped.count()
    names=set(train.columns);linear='features_lr' if 'features_lr' in names else 'features'; maxbins=int(os.getenv('LAB_MAX_BINS','128'))
    # Existing fitted models preserved; variants explicitly named. Re-evaluation uses same holdout.
    for name,obj in existing.items():
        if isinstance(obj,tuple):model,alpha=obj
        else:model,alpha=obj,None
        def score(d,model=model,alpha=alpha):
            x=probabilities(model,d)
            if alpha is not None:
                x=x.withColumn('adj',F.array(*[F.col('p')[j]/F.lit(float(max(prior[j],EPS)**alpha)) for j in range(k)]));x=x.withColumn('p',F.expr('transform(adj, x -> x / aggregate(adj, cast(0 as double), (s,v) -> s+v))')).drop('adj')
            return x
        try:rows.append(eval_model(name,score,train,val,test,k,prior,objective,costs,ordinal,importance=importance_of(model,feature_names.get(model.getFeaturesCol(),[])),note='Исходная модель; повторная оценка.'))
        except Exception as e:fail.append(dict(name=name,error=str(e)[:600]));print('Failed',name,e)
    # native Spark candidates; tree caps protect the existing 8-core worker
    specs=[('Decision Tree',DecisionTreeClassifier(featuresCol='features',maxDepth=9,maxBins=maxbins,seed=seed),capped,nc),('LogReg · Elastic Net',LogisticRegression(featuresCol=linear,maxIter=45,regParam=.001,elasticNetParam=.5),train,n),('Gaussian Naive Bayes',NaiveBayes(featuresCol=linear,modelType='gaussian'),capped,nc)]
    if k==2:specs.append(('GBT · compact',GBTClassifier(featuresCol='features',maxIter=35,maxDepth=5,maxBins=maxbins,seed=seed),capped,nc))
    # multiclass GBT is not supported natively; RF weighted works for both
    weight=F.array(*[F.lit(float(n/(k*max(1,x)))) for x in tr]);weighted=capped.withColumn('lab_weight',F.element_at(weight,F.col('label').cast('int')+1))
    specs.append(('RF · balanced sample weights',RandomForestClassifier(featuresCol='features',weightCol='lab_weight',numTrees=30,maxDepth=10,maxBins=maxbins,seed=seed),weighted,nc))
    if os.getenv('LAB_SPARK_XGB','0')=='1':
        try:
            from xgboost.spark import SparkXGBClassifier
            specs.append(('Spark XGBoost',SparkXGBClassifier(features_col=linear,label_col='label',num_workers=int(os.getenv('LAB_XGB_WORKERS','2')),n_estimators=60,max_depth=6,learning_rate=.1,random_state=seed),capped,nc))
        except Exception as e:fail.append(dict(name='Spark XGBoost',error=str(e)[:600]))
    if os.getenv('LAB_SPARK_MLP','0')=='1':
        try:
            from pyspark.ml import Pipeline
            from pyspark.ml.feature import StandardScaler
            from pyspark.ml.classification import MultilayerPerceptronClassifier
            dim=len(capped.select(linear).first()[0]);specs.append(('Spark MLP',Pipeline(stages=[StandardScaler(inputCol=linear,outputCol='lab_scaled',withStd=True,withMean=False),MultilayerPerceptronClassifier(featuresCol='lab_scaled',layers=[dim,32,k],maxIter=40,seed=seed)]),capped,nc))
        except Exception as e:fail.append(dict(name='Spark MLP',error=str(e)[:600]))
    for name,est,frame,nrows in specs:
        try:
            st=time.perf_counter();m=est.fit(frame);elapsed=time.perf_counter()-st
            rows.append(eval_model(name,lambda d:probabilities(m,d),train,val,test,k,prior,objective,costs,ordinal,elapsed,nrows,importance_of(m,feature_names.get(m.getFeaturesCol() if hasattr(m,'getFeaturesCol') else linear,[])),note='Spark MLlib; train cap указан отдельно.'))
            if os.getenv('LAB_SAVE_MODELS','0')=='1':m.write().overwrite().save((root/'models'/'classification'/task/('lab_'+str(len(rows)))).resolve().as_uri())
        except Exception as e:fail.append(dict(name=name,error=str(e)[:600]));print('Failed',name,e)
    if ordinal:
        try:
            st=time.perf_counter();ms=ordinal_fit(train,linear,k);elapsed=time.perf_counter()-st
            rows.append(eval_model('Ordinal · cumulative LR',lambda d:ordinal_score(ms,d),train,val,test,k,prior,objective,costs,True,elapsed,n,note='K−1 бинарных LR; монотонная коррекция cumulative probabilities.'))
        except Exception as e:fail.append(dict(name='Ordinal · cumulative LR',error=str(e)[:600]))
    if task=='network_intrusion' and os.getenv('LAB_BALANCE_MODE','full')!='off':
        try:
            from lab_imbalance import balance_experiments
            more,problems=balance_experiments(train,val,test,prior,tr,seed);rows.extend(more);fail.extend(problems)
        except Exception as e:fail.append(dict(name='Resampling experiments',error=str(e)[:600]))
    rows.append(eval_model('Baseline · train prior',lambda d:constant_score(d,prior),train,val,test,k,prior,objective,costs,ordinal,0,0,note='Константные вероятности из train; порог подобран на val.'))
    capped.unpersist()
    return finish(root,task,classes,rows,fail,tr,va,te,objective,source,split_note,ordinal,costs)

def finish(root,task,classes,rows,fail,tr,va,te,objective,source,split_note,ordinal=False,costs=None):
    valid=[r for r in rows if not r['name'].startswith('Baseline') and r['validation']['metrics'].get(objective) is not None]
    best=(min if objective=='cost_per_1000' else max)(valid,key=lambda r:r['validation']['metrics'][objective])['name'] if valid else None
    report=dict(task=task,kind='ordinal' if ordinal else 'binary' if len(classes)==2 else 'multiclass',classes=classes,split_counts={'train':tr,'validation':va,'test':te},models=rows,failed=fail,best_model=best,selection_metric=objective,source=source,split_note=split_note,costs=costs,notes=['Train/validation/test разделены. Лучший алгоритм и порог выбираются на validation.','ROC/PR/AP, KS, Lift и пороговые кривые по 201 бину; точечные метрики и probability losses по полным Spark-выборкам.','Brier: binary mean squared error; multiclass mean sum squared errors. ECE: 10 bins, binary positive / multiclass top-label.','OvO AUC на Spark — Hand–Till, по попарным гистограммам; для Iris — точный. Нулевые знаменатели point metrics → 0, неопределённые LR → null.','Wilson CI для accuracy предполагает независимость объектов и может быть слишком узким при группировке/временной зависимости.'])
    write_report(root,task,report);return report
