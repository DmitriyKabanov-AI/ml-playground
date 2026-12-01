"""Large text datasets: ordinal Yelp and multilabel arXiv. Spark-only training/evaluation."""
import os,time
from pathlib import Path
import numpy as np
from lab_metrics import BINS,EPS,div,curve_from_hist,choose_threshold,cm_metrics,write_report
from lab_spark import count_classes,eval_model,ordinal_fit,ordinal_score,probabilities,constant_score,finish

def data_file(shared,task,filename,handle=None):
    p=Path(os.getenv(task.upper()+'_JSON',str(Path(shared)/task/filename)))
    if p.is_file():
        if not p.resolve().is_relative_to(Path(shared).resolve()):
            raise ValueError(f'Place JSON under shared directory {shared} or copy it there: {p}')
        return p.resolve()
    if handle:
        os.environ['KAGGLEHUB_CACHE']=str(Path(shared)/'kagglehub')
        import kagglehub
        d=Path(kagglehub.dataset_download(handle)); found=list(d.rglob(filename))
        if found and found[0].resolve().is_relative_to(Path(shared).resolve()):return found[0].resolve()
    raise FileNotFoundError(f'Place {filename} in {p.parent}; see CLASSIFICATION_PATCH.md')

def text_features(df,seed=42,chronological=False):
    from pyspark.sql import functions as F
    from pyspark.ml import Pipeline
    from pyspark.ml.feature import RegexTokenizer,StopWordsRemover,HashingTF,IDF
    from pyspark import StorageLevel
    if chronological:
        # Ties (same date) never straddle folds.
        cuts=df.approxQuantile('timestamp',[.7,.8],.001)
        if len(cuts)!=2 or cuts[0]>=cuts[1]:raise ValueError('Not enough distinct dates for chronological split')
        df=df.withColumn('fold',F.when(F.col('timestamp')<cuts[0],'train').when(F.col('timestamp')<cuts[1],'val').otherwise('test'))
    else:
        q=F.pmod(F.xxhash64('id',F.lit(seed)),F.lit(100))
        df=df.withColumn('fold',F.when(q<70,'train').when(q<80,'val').otherwise('test'))
    # IDF fitted ONLY on train; sparse nonnegative vectors useful for NB and LR.
    pipe=Pipeline(stages=[RegexTokenizer(inputCol='text',outputCol='tokens',pattern=r'\W+',minTokenLength=2),StopWordsRemover(inputCol='tokens',outputCol='terms'),HashingTF(inputCol='terms',outputCol='tf',numFeatures=int(os.getenv('LAB_TEXT_DIM','8192'))),IDF(inputCol='tf',outputCol='features',minDocFreq=3)])
    prep=pipe.fit(df.where(F.col('fold')=='train'));cols=[x for x in df.columns if x!='text'];vec=prep.transform(df).select(*cols,'features').persist(StorageLevel.MEMORY_AND_DISK)
    vec.count();return vec,prep

def cap_train(train,seed):
    from pyspark import StorageLevel
    n=train.count();cap=int(os.getenv('LAB_TEXT_TRAIN_CAP','1000000'));tr=train.sample(False,min(1.,cap/n),seed).persist(StorageLevel.MEMORY_AND_DISK);return tr,tr.count()

def run_yelp(spark,root,shared,seed=42):
    from pyspark.sql import functions as F,types as T
    from pyspark.ml.classification import LogisticRegression,NaiveBayes
    schema='review_id string, text string, stars double, date string'
    path=data_file(shared,'yelp','yelp_academic_dataset_review.json')
    raw=spark.read.schema(schema).json(path.as_uri()).select(F.col('review_id').alias('id'),'text',(F.col('stars')-1).cast('double').alias('label'),F.unix_timestamp('date').cast('double').alias('timestamp')).where('id is not null and length(trim(text)) > 0 and label between 0 and 4 and label = floor(label) and timestamp is not null').dropDuplicates(['id'])
    vec,prep=text_features(raw,seed,True);train=vec.where("fold='train'");val=vec.where("fold='val'");test=vec.where("fold='test'");k=5;classes=[str(i)+' ★' for i in range(1,6)]
    tr,va,te=[count_classes(x,k) for x in (train,val,test)];prior=tr/tr.sum();capped,n=cap_train(train,seed);rows=[];fail=[];trained={}
    specs=[('Multinomial Logistic Regression',LogisticRegression(featuresCol='features',family='multinomial',maxIter=50,regParam=.001)),('Naive Bayes · multinomial',NaiveBayes(modelType='multinomial',smoothing=1.0)),('Naive Bayes · complement',NaiveBayes(modelType='complement',smoothing=1.0))]
    for name,est in specs:
        try:
            st=time.perf_counter();m=est.fit(capped);sec=time.perf_counter()-st
            rows.append(eval_model(name,lambda d:probabilities(m,d),train,val,test,k,prior,ordinal=True,seconds=sec,train_rows=n,note='Sparse TF-IDF; train cap; full holdouts.'));trained[name]=[m]
        except Exception as e:fail.append(dict(name=name,error=str(e)[:600]));print('Failed',name,e)
    try:
        st=time.perf_counter();ms=ordinal_fit(capped,'features',k);sec=time.perf_counter()-st
        rows.append(eval_model('Ordinal · cumulative LR',lambda d:ordinal_score(ms,d),train,val,test,k,prior,ordinal=True,seconds=sec,train_rows=n,note='Монотонные P(y>j); класс = argmax.'));trained['Ordinal · cumulative LR']=ms
    except Exception as e:fail.append(dict(name='Ordinal · cumulative LR',error=str(e)[:600]))
    rows.append(eval_model('Baseline · train prior',lambda d:constant_score(d,prior),train,val,test,k,prior,ordinal=True,seconds=0,train_rows=0))
    capped.unpersist();vec.unpersist()
    report=finish(root,'yelp_reviews',classes,rows,fail,tr,va,te,'f1_macro','Yelp Open Dataset · https://www.yelp.com/dataset','Хронологическое разбиение ≈70/10/20 по дате публикации; весь корпус очищается на Spark. Текст → звёзды. Дата, ID и votes не входят в признаки.',True)
    save_text_model(root,'yelp_reviews',report,prep,trained)
    return report

def multilabel_hist(sc,k):
    from pyspark.sql import functions as F
    h=[(np.zeros(BINS+1,int),np.zeros(BINS+1,int)) for _ in range(k)]
    for r in sc.select('labels',F.posexplode('p').alias('j','score')).withColumn('bin',F.least(F.lit(BINS),F.floor(F.col('score')*BINS+1e-10)).cast('int')).withColumn('pos',F.expr('labels[j]')).groupBy('j','bin','pos').count().collect():h[r.j][r.pos][r.bin]=r['count']
    return h

def multilabel_eval(sc,classes,thresholds,h=None,prior=None):
    from pyspark.sql import functions as F
    k=len(classes);h=multilabel_hist(sc,k) if h is None else h
    sc=sc.withColumn('pred',F.array(*[(F.col('p')[j]>=F.lit(float(t))).cast('int') for j,t in enumerate(thresholds)]))
    sc=sc.withColumn('tp',F.expr('aggregate(zip_with(labels,pred,(a,b)->a*b),0,(s,x)->s+x)')).withColumn('actual_n',F.expr('aggregate(labels,0,(s,x)->s+x)')).withColumn('pred_n',F.expr('aggregate(pred,0,(s,x)->s+x)')).withColumn('fp',F.col('pred_n')-F.col('tp')).withColumn('fn',F.col('actual_n')-F.col('tp'))
    # Ranking metrics: ties are pessimistic for coverage, neutral half-credit for ranking loss.
    sc=sc.withColumn('lrap',F.expr('CASE WHEN actual_n=0 THEN 1D ELSE aggregate(filter(sequence(0,size(p)-1),i->labels[i]=1),0D,(s,i)->s+cast(size(filter(sequence(0,size(p)-1),j->labels[j]=1 AND p[j]>=p[i])) as double)/size(filter(p,x->x>=p[i])))/actual_n END')).withColumn('ranking_loss',F.expr('CASE WHEN actual_n=0 OR actual_n=size(p) THEN 0D ELSE aggregate(filter(sequence(0,size(p)-1),i->labels[i]=1),0D,(s,i)->s+aggregate(filter(sequence(0,size(p)-1),j->labels[j]=0),0D,(v,j)->v+CASE WHEN p[j]>p[i] THEN 1D WHEN p[j]=p[i] THEN 0.5D ELSE 0D END))/(actual_n*(size(p)-actual_n)) END')).withColumn('coverage',F.expr('CASE WHEN actual_n=0 THEN 0 ELSE size(filter(p,x->x>=array_min(transform(filter(sequence(0,size(p)-1),i->labels[i]=1),i->p[i])))) END'))
    z=sc.agg(F.count('*').alias('n'),F.sum('tp').alias('tp'),F.sum('fp').alias('fp'),F.sum('fn').alias('fn'),F.avg((F.col('pred')==F.col('labels')).cast('double')).alias('subset_accuracy'),F.avg((F.col('fp')+F.col('fn'))/k).alias('hamming_loss'),F.avg(F.when(F.col('actual_n')+F.col('pred_n')-F.col('tp')==0,1.).otherwise(F.col('tp')/(F.col('actual_n')+F.col('pred_n')-F.col('tp')))).alias('jaccard_samples'),F.avg(F.when(F.col('actual_n')+F.col('pred_n')==0,1.).otherwise(2*F.col('tp')/(F.col('actual_n')+F.col('pred_n')))).alias('f1_samples'),F.avg('actual_n').alias('label_cardinality'),F.avg('pred_n').alias('predicted_cardinality'),F.avg('lrap').alias('lrap'),F.avg('ranking_loss').alias('ranking_loss'),F.avg('coverage').alias('coverage_error')).first().asDict()
    n=z.pop('n');tp,fp,fn=[z.pop(key) for key in ('tp','fp','fn')];z.update(precision_micro=float(div(tp,tp+fp)),recall_micro=float(div(tp,tp+fn)),f1_micro=float(div(2*tp,2*tp+fp+fn)),label_density=z['label_cardinality']/k)
    # Exact per-label confusion and probability losses on all records, not bin midpoints
    long=sc.select('labels','pred',F.posexplode('p').alias('j','score')).select('j','score',F.expr('labels[j]').alias('actual'),F.expr('pred[j]').alias('predicted'))
    cm=np.zeros((k,2,2),int)
    for r in long.groupBy('j','actual','predicted').count().collect():cm[r.j,r.actual,r.predicted]=r['count']
    p=F.least(F.lit(1-EPS),F.greatest(F.lit(EPS),F.col('score')))
    loss=long.agg(F.avg(-F.col('actual')*F.log(p)-(1-F.col('actual'))*F.log(1-p)).alias('log_loss'),F.avg(F.pow(F.col('score')-F.col('actual'),2)).alias('brier_score')).first().asDict();z.update(loss)
    if prior is not None:
        ref=sum(cm[j,1].sum()*(1-prior[j])**2+cm[j,0].sum()*prior[j]**2 for j in range(k))/(n*k);z['brier_skill_score']=1-z['brier_score']/ref if ref>0 else None
    cal=[r.asDict() for r in long.withColumn('bin',F.least(F.lit(9),F.floor(F.col('score')*10)).cast('int')).groupBy('bin').agg(F.avg('score').alias('predicted'),F.avg('actual').alias('observed'),F.count('*').alias('count')).orderBy('bin').collect()]
    d=[abs(r['predicted']-r['observed']) for r in cal];z.update(ece=sum(v*r['count'] for v,r in zip(d,cal))/(n*k),mce=max(d))
    z['hamming_accuracy']=1-z['hamming_loss'];z['jaccard_micro']=float(div(tp,tp+fp+fn));z['f0.5_micro']=float(div(1.25*tp,1.25*tp+.25*fn+fp));z['f2_micro']=float(div(5*tp,5*tp+4*fn+fp))
    if any(int(np.sum(a)+np.sum(b))!=n for a,b in h):raise ValueError('Invalid multilabel histogram count')
    pcs=[];curves=[]
    for j in range(k):
        m,pc=cm_metrics(cm[j]);pcs.append(pc[1]);curves.append(curve_from_hist(*h[j]))
    for key in ('precision','recall','f1','f05','f2','specificity'):
        v=[p[key] for p in pcs];sup=[p['support'] for p in pcs];z[key+'_macro']=float(np.mean(v));z[key+'_weighted']=float(np.average(v,weights=sup)) if sum(sup) else None
    for key in ('roc_auc','average_precision','pr_auc_trapezoid','ks'):
        ids=[i for i,c in enumerate(curves) if c[key] is not None];v=[curves[i][key] for i in ids];w=[pcs[i]['support'] for i in ids];z[key+'_macro']=float(np.mean(v)) if v else None;z[key+'_weighted']=float(np.average(v,weights=w)) if v and sum(w) else None
    micro=curve_from_hist(np.sum([a for a,b in h],axis=0),np.sum([b for a,b in h],axis=0))
    for key in ('roc_auc','average_precision','pr_auc_trapezoid'):z[key+'_micro']=micro[key]
    return dict(metrics=z,per_class=pcs,label_confusions=cm,probability=curves,calibration=cal,thresholds=thresholds)

def run_arxiv(spark,root,shared,seed=42):
    from pyspark.sql import functions as F
    from pyspark.ml.classification import LogisticRegression,NaiveBayes
    from pyspark.ml.functions import vector_to_array
    from pyspark import StorageLevel
    path=data_file(shared,'arxiv','arxiv-metadata-oai-snapshot.json','Cornell-University/arxiv')
    raw=spark.read.schema('id string, title string, abstract string, categories string').json(path.as_uri()).select('id',F.concat_ws(' ',F.coalesce('title',F.lit('')),F.coalesce('abstract',F.lit(''))).alias('text'),F.expr("array_distinct(transform(split(trim(categories), ' +'), x -> split(x, '[.]')[0]))").alias('domains')).where('id is not null and length(trim(text)) > 0 and size(domains)>0').dropDuplicates(['id'])
    vec,prep=text_features(raw,seed,False);train0=vec.where("fold='train'")
    labels=[r['domain'] for r in train0.select(F.explode('domains').alias('domain')).groupBy('domain').count().orderBy(F.desc('count'),'domain').limit(int(os.getenv('LAB_ARXIV_LABELS','8'))).collect()];k=len(labels)
    # Keep papers outside selected domains: their selected label set is empty.
    from pyspark.sql import functions as F
    v=vec.withColumn('labels',F.array(*[F.array_contains('domains',a).cast('int') for a in labels])).drop('domains')
    train=v.where("fold='train'");val=v.where("fold='val'");test=v.where("fold='test'");counts={};sizes={}
    for name,df in [('train',train),('validation',val),('test',test)]:
        r=df.agg(F.count('*').alias('n'),*[F.sum(F.col('labels')[j]).alias(str(j)) for j in range(k)]).first();sizes[name]=r.n;counts[name]=[int(r[str(j)]) for j in range(k)]
    prior=np.asarray(counts['train'])/sizes['train'];capped,n=cap_train(train,seed);rows=[];fail=[];trained={}
    def evaluate_family(name,score,sec,n):
        vs=score(val).persist(StorageLevel.MEMORY_AND_DISK)
        try:
            h=multilabel_hist(vs,k);ths=[choose_threshold(curve_from_hist(*x),'f1') for x in h];ev=multilabel_eval(vs,labels,ths,h,prior)
        finally:vs.unpersist()
        st=time.perf_counter();ts=score(test).persist(StorageLevel.MEMORY_AND_DISK)
        try:
            nt=ts.count();infer=time.perf_counter()-st;et=multilabel_eval(ts,labels,ths,prior=prior)
        finally:ts.unpersist()
        rows.append(dict(name=name,validation=ev,test=et,train_seconds=sec,train_rows=n,inference_seconds=infer,inference_rows=nt,note='Independent binary relevance; thresholds by validation F1.'))
    for family in ['Logistic Regression','Multinomial NB']:
        try:
            ms=[];st=time.perf_counter()
            for j in range(k):
                opts=dict(labelCol='binary_label',featuresCol='features',probabilityCol=f'pr{j}',predictionCol=f'y{j}',rawPredictionCol=f'r{j}')
                est=LogisticRegression(maxIter=40,regParam=.001,**opts) if family=='Logistic Regression' else NaiveBayes(modelType='multinomial',**opts)
                ms.append(est.fit(capped.withColumn('binary_label',F.col('labels')[j].cast('double'))))
            sec=time.perf_counter()-st
            def score(df):
                for j,m in enumerate(ms):df=m.transform(df).withColumn(f'q{j}',vector_to_array(f'pr{j}')[1]).drop(f'pr{j}',f'y{j}',f'r{j}')
                return df.select('labels',F.array(*[F.col(f'q{j}') for j in range(k)]).alias('p'))
            evaluate_family('Binary relevance · '+family,score,sec,n);trained['Binary relevance · '+family]=ms
        except Exception as e:fail.append(dict(name=family,error=str(e)[:600]));print('Failed',family,e)
    evaluate_family('Baseline · train prior',lambda d:d.select('labels',F.array(*[F.lit(float(x)) for x in prior]).alias('p')),0,0)
    capped.unpersist();vec.unpersist();valid=[r for r in rows if not r['name'].startswith('Baseline')];best=max(valid,key=lambda r:r['validation']['metrics']['f1_macro'])['name'] if valid else None
    report=dict(task='arxiv_multilabel',kind='multilabel',classes=labels,split_counts=counts,split_sizes=sizes,models=rows,failed=fail,best_model=best,selection_metric='f1_macro',source='https://www.kaggle.com/datasets/Cornell-University/arxiv',split_note='Hash по ID 70/10/20; top-N доменов определяется только по train; остальные документы могут иметь пустое множество целевых меток.',notes=['Labels are coarse domains (prefix before dot), independent probabilities, not softmax.','Подбор отдельного порога F1 на validation; полная оценка test.','Ranking loss: half-credit for ties; LRAP and coverage with ties; empty true set LRAP=1.','ROC/PR/AP histogram approximation; log loss/Brier averaged over labels; calibration micro.'])
    write_report(root,'arxiv_multilabel',report);save_text_model(root,'arxiv_multilabel',report,prep,trained);return report


def save_text_model(root,task,report,prep,trained):
    if os.getenv('LAB_SAVE_TEXT_MODELS','1')!='1' or report['best_model'] not in trained:return
    path=Path(root)/'models'/'classification'/task/'lab_best';path.mkdir(parents=True,exist_ok=True)
    try:
        prep.write().overwrite().save((path/'preprocessing').resolve().as_uri())
        for i,m in enumerate(trained[report['best_model']]):m.write().overwrite().save((path/f'model_{i}').resolve().as_uri())
        import json
        from lab_metrics import native
        model=next(m for m in report['models'] if m['name']==report['best_model'])
        manifest=dict(model=model['name'],classes=report['classes'],thresholds=model['validation'].get('thresholds'),n_models=len(trained[report['best_model']]),kind=report['kind'])
        (path/'manifest.json').write_text(json.dumps(native(manifest),ensure_ascii=False,indent=2),encoding='utf-8');report['model_path']=str(path.relative_to(root))
    except Exception as e:report['failed'].append(dict(name='Save model',error=str(e)[:600]))
    write_report(root,task,report)
