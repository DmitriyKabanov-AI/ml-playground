"""Bounded training-only resampling experiments for numeric Network Intrusion.
Full Spark validation/test. Synthetic examples are for education, not evidence that
such network flows are physically valid. No val/test rows reach the driver.
"""
import os,time
import numpy as np
from lab_spark import eval_model,probabilities

def balance_experiments(train,val,test,prior,counts,seed=42):
    from pyspark.sql import functions as F
    from pyspark.ml.linalg import Vectors
    from pyspark.ml.classification import LogisticRegression
    from sklearn.preprocessing import StandardScaler
    from imblearn.over_sampling import RandomOverSampler,SMOTE,BorderlineSMOTE,ADASYN
    from imblearn.under_sampling import RandomUnderSampler
    from imblearn.combine import SMOTETomek,SMOTEENN
    rows=[];failed=[]
    # Hard cap BEFORE collecting; retain all rare objects up to half the cap.
    cap=int(os.getenv('LAB_RESAMPLE_DRIVER_CAP','12000'));cap=max(100,min(cap,30000))
    minority=int(np.argmin(counts));majority=1-minority;half=cap//2
    rare=train.where(F.col('label')==float(minority)).sample(False,min(1.,half/max(1,counts[minority])),seed).limit(half).select('label','features').collect()
    rest=cap-len(rare);common=train.where(F.col('label')==float(majority)).sample(False,min(1.,rest/max(1,counts[majority])),seed).limit(rest).select('label','features').collect()
    sample=rare+common
    if min(len(rare),len(common))<6:return [],[dict(name='Resampling',error='Fewer than 6 observations in one sampled class; SMOTE cannot be estimated safely.')]
    X=np.stack([r.features.toArray() for r in sample]);y=np.array([int(r.label) for r in sample]);sc=StandardScaler().fit(X);Z=sc.transform(X)
    ratio=float(min(len(rare),len(common))/max(len(rare),len(common)));target=min(1.,max(.5,ratio+.05));nn=min(5,min(len(rare),len(common))-1)
    smote=lambda:SMOTE(sampling_strategy=target,k_neighbors=nn,random_state=seed)
    methods=[('Bounded original',None),('Random oversampling',RandomOverSampler(sampling_strategy=target,random_state=seed)),('Random undersampling',RandomUnderSampler(sampling_strategy=target,random_state=seed)),('SMOTE',smote()),('Borderline-SMOTE',BorderlineSMOTE(sampling_strategy=target,k_neighbors=nn,random_state=seed)),('ADASYN',ADASYN(sampling_strategy=target,n_neighbors=nn,random_state=seed)),('SMOTE-Tomek',SMOTETomek(smote=smote(),random_state=seed)),('SMOTE-ENN',SMOTEENN(smote=smote(),random_state=seed))]
    for name,resampler in methods:
        full_name='LogReg · '+name
        try:
            st=time.perf_counter();a,b=(Z,y) if resampler is None else resampler.fit_resample(Z,y)
            if len(np.unique(b))<2:raise ValueError('Resampler removed one of the classes')
            # Inverse scaler before fitting native Spark logistic regression, so validation and test use the same schema.
            a=sc.inverse_transform(a)
            frame=train.sparkSession.createDataFrame([(float(l),Vectors.dense(x)) for x,l in zip(a,b)],['label','features'])
            m=LogisticRegression(featuresCol='features',maxIter=50,regParam=.001).fit(frame);elapsed=time.perf_counter()-st
            rows.append(eval_model(full_name,lambda d:probabilities(m,d),train,val,test,2,prior,objective='mcc',seconds=elapsed,train_rows=len(b),note=f'Ограниченный train ({len(y):,} исходных строк → {len(b):,}); resampling в стандартизированном пространстве, затем Spark LR; полные val/test. Синтетические потоки не гарантируют физическую реалистичность.'))
        except Exception as e:failed.append(dict(name=full_name,error=str(e)[:600]));print('Failed',full_name,e)
    return rows,failed
