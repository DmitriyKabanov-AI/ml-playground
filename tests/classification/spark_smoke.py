"""Run inside original ML container: python tests/classification/spark_smoke.py.
Tiny data, no dataset download. Not part of unittest: requires PySpark and Java.
"""
import sys
from pathlib import Path
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'notebooks'/'classification'))
from pyspark.sql import SparkSession
from lab_spark import evaluate
from lab_metrics import evaluate_numpy
from lab_text import multilabel_eval
spark=SparkSession.builder.master('local[2]').appName('classification-lab-smoke').config('spark.sql.shuffle.partitions','2').getOrCreate()
try:
    y=[0,1,2,0,1,2];p=[[.8,.1,.1],[.2,.7,.1],[.1,.1,.8],[.2,.3,.5],[.6,.3,.1],[.2,.4,.4]]
    df=spark.createDataFrame([(a,b) for a,b in zip(y,p)],'label int,p array<double>')
    a=evaluate(df,3,[1/3]*3,True);b=evaluate_numpy(y,p,ordinal=True,prior=[1/3]*3)
    assert a['confusion_matrix']==b['confusion_matrix']
    for key in ['accuracy','f1_macro','mcc','log_loss','brier_score','ordinal_mae','roc_auc_ovr_macro','roc_auc_ovo_macro','top2_accuracy']:
        assert np.isclose(a['metrics'][key],b['metrics'][key]),(key,a['metrics'][key],b['metrics'][key])
    y=[0,0,1,1];p=[[.9,.1],[.4,.6],[.3,.7],[.6,.4]];df=spark.createDataFrame(list(zip(y,p)),'label int,p array<double>')
    a=evaluate(df,2,[.5,.5],threshold=.5,costs=(25,100));b=evaluate_numpy(y,p,threshold=.5,costs=(25,100),prior=[.5,.5]);assert a['confusion_matrix']==b['confusion_matrix'];assert np.isclose(a['metrics']['log_loss'],b['metrics']['log_loss'])
    df=spark.createDataFrame([([1,0],[.9,.2]),([0,1],[.1,.8]),([1,1],[.7,.3]),([0,0],[.1,.2])],'labels array<int>,p array<double>')
    r=multilabel_eval(df,['A','B'],[.5,.5],prior=[.5,.5]);assert np.isclose(r['metrics']['subset_accuracy'],.75);assert np.isclose(r['metrics']['hamming_loss'],.125);assert sum(map(sum,r['label_confusions'][0]))==4
    print('Spark smoke passed')
finally:spark.stop()
