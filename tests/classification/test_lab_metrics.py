import sys,unittest
from pathlib import Path
import numpy as np
from sklearn.metrics import (accuracy_score,balanced_accuracy_score,f1_score,roc_auc_score,average_precision_score,precision_recall_curve,auc,log_loss,brier_score_loss,matthews_corrcoef,cohen_kappa_score,mean_absolute_error,mean_squared_error,confusion_matrix)
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'notebooks'/'classification'))
from lab_metrics import evaluate_numpy,cm_metrics,curve_from_hist,choose_threshold,BINS
class MetricsTests(unittest.TestCase):
    def test_binary(self):
        y=np.array([0,0,0,1,1,1,0,1]);p=np.array([.1,.2,.6,.8,.9,.4,.3,.7]);pred=(p>=.5).astype(int);r=evaluate_numpy(y,np.c_[1-p,p],threshold=.5,prior=[.5,.5],costs=(25,100));m=r['metrics'];pp,rr,_=precision_recall_curve(y,p)
        for k,v in {'accuracy':accuracy_score(y,pred),'balanced_accuracy':balanced_accuracy_score(y,pred),'f1':f1_score(y,pred),'roc_auc':roc_auc_score(y,p),'average_precision':average_precision_score(y,p),'pr_auc_trapezoid':auc(rr,pp),'log_loss':log_loss(y,p),'brier_score':brier_score_loss(y,p),'mcc':matthews_corrcoef(y,pred),'kappa':cohen_kappa_score(y,pred),'cost_per_1000':(25+100)/8*1000}.items():self.assertAlmostEqual(m[k],v,places=9,msg=k)
        self.assertEqual(r['confusion_matrix'],confusion_matrix(y,pred).tolist())
    def test_multiclass_and_column_vector(self):
        y=np.array([0,1,2,0,1,2]);p=np.array([[.8,.1,.1],[.2,.7,.1],[.1,.1,.8],[.2,.3,.5],[.6,.3,.1],[.2,.4,.4]]);pred=p.argmax(1);m=evaluate_numpy(y,p,pred[:,None],ordinal=True,prior=[1/3]*3);self.assertEqual(sum(map(sum,m['confusion_matrix'])),len(y));s=m['metrics']
        self.assertAlmostEqual(s['f1_macro'],f1_score(y,pred,average='macro'));self.assertAlmostEqual(s['f1_micro'],accuracy_score(y,pred));self.assertAlmostEqual(s['roc_auc_ovo_macro'],roc_auc_score(y,p,multi_class='ovo',average='macro'));self.assertAlmostEqual(s['ordinal_mae'],mean_absolute_error(y,pred));self.assertAlmostEqual(s['ordinal_rmse'],mean_squared_error(y,pred)**.5);self.assertAlmostEqual(s['quadratic_weighted_kappa'],cohen_kappa_score(y,pred,weights='quadratic'))
    def test_threshold_ends(self):
        neg=np.zeros(BINS+1);pos=neg.copy();neg[BINS]=5;pos[BINS]=2;c=curve_from_hist(neg,pos);self.assertEqual(c['thresholds'][0]['fp'],0);self.assertEqual(c['thresholds'][-1]['tp'],2);self.assertGreater(choose_threshold(c,'cost',(100,0)),1)
    def test_invalid_probability(self):
        with self.assertRaises(ValueError):evaluate_numpy([0,1],[[.2,.2],[.4,.6]])
if __name__=='__main__':unittest.main()
