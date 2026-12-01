"""Broad classical classifier benchmark on Iris. No large dataset is collected from Spark."""
import time,os
import numpy as np
from lab_metrics import evaluate_numpy,write_report,curve_from_hist,cm_metrics

def run_iris(root,X,y,features,classes,seed=42):
    from sklearn.base import clone
    from sklearn.model_selection import train_test_split,StratifiedKFold,cross_val_score,learning_curve,validation_curve,GridSearchCV,RandomizedSearchCV
    from sklearn.preprocessing import StandardScaler
    from sklearn.pipeline import make_pipeline
    from sklearn.linear_model import LogisticRegression,SGDClassifier,Perceptron
    from sklearn.tree import DecisionTreeClassifier
    from sklearn.ensemble import RandomForestClassifier,ExtraTreesClassifier,GradientBoostingClassifier,HistGradientBoostingClassifier,AdaBoostClassifier,VotingClassifier,StackingClassifier
    from sklearn.neighbors import KNeighborsClassifier
    from sklearn.svm import SVC,LinearSVC
    from sklearn.naive_bayes import GaussianNB
    from sklearn.discriminant_analysis import LinearDiscriminantAnalysis,QuadraticDiscriminantAnalysis
    from sklearn.neural_network import MLPClassifier
    from sklearn.calibration import CalibratedClassifierCV
    from sklearn.dummy import DummyClassifier
    from sklearn.inspection import permutation_importance
    from sklearn.metrics import f1_score
    from sklearn.decomposition import PCA
    import joblib
    X=np.asarray(X);y=np.asarray(y);k=len(classes)
    xt,xe,yt,ye=train_test_split(X,y,test_size=.2,stratify=y,random_state=seed)
    xt,xv,yt,yv=train_test_split(xt,yt,test_size=.25,stratify=yt,random_state=seed)
    prior=np.bincount(yt,minlength=k)/len(yt)
    cv=StratifiedKFold(3,shuffle=True,random_state=seed)
    def scaled(m):return make_pipeline(StandardScaler(),m)
    def calibrated(m):return CalibratedClassifierCV(scaled(m),method='sigmoid',cv=cv)
    lr=scaled(LogisticRegression(max_iter=1000,random_state=seed));rf=RandomForestClassifier(n_estimators=80,random_state=seed,n_jobs=1);svm=scaled(SVC(probability=True,random_state=seed))
    models={'Baseline · prior':DummyClassifier(strategy='prior'),'Logistic Regression':lr,'Decision Tree':DecisionTreeClassifier(max_depth=5,random_state=seed),'Random Forest':rf,'Extra Trees':ExtraTreesClassifier(n_estimators=80,random_state=seed,n_jobs=1),'Gradient Boosting':GradientBoostingClassifier(random_state=seed),'HistGradientBoosting':HistGradientBoostingClassifier(max_iter=80,random_state=seed),'AdaBoost':AdaBoostClassifier(n_estimators=50,random_state=seed),'KNN':scaled(KNeighborsClassifier(n_neighbors=5)),'SVM RBF':svm,'Linear SVM · Platt':calibrated(LinearSVC(random_state=seed,max_iter=5000)),'SGD · log loss':scaled(SGDClassifier(loss='log_loss',random_state=seed,max_iter=2000)),'Perceptron · Platt':calibrated(Perceptron(random_state=seed)),'Gaussian NB':GaussianNB(),'LDA':LinearDiscriminantAnalysis(),'QDA':QuadraticDiscriminantAnalysis(reg_param=.01),'MLP':scaled(MLPClassifier(hidden_layer_sizes=(32,16),max_iter=600,random_state=seed)),'Voting · soft':VotingClassifier([('lr',lr),('rf',rf),('svm',svm)],voting='soft'),'Stacking':StackingClassifier([('lr',lr),('rf',rf),('svm',svm)],cv=cv,final_estimator=LogisticRegression(max_iter=1000))}
    fail=[]
    try:
        from xgboost import XGBClassifier
        models['XGBoost']=XGBClassifier(n_estimators=70,max_depth=3,learning_rate=.1,random_state=seed,n_jobs=1,eval_metric='mlogloss')
    except Exception as e:fail.append(dict(name='XGBoost',error=str(e)))
    try:
        from lightgbm import LGBMClassifier
        models['LightGBM']=LGBMClassifier(n_estimators=70,num_leaves=12,min_child_samples=5,verbosity=-1,random_state=seed,n_jobs=1)
    except Exception as e:fail.append(dict(name='LightGBM',error=str(e)))
    try:
        from catboost import CatBoostClassifier
        models['CatBoost']=CatBoostClassifier(iterations=70,depth=4,verbose=False,random_seed=seed,thread_count=1,allow_writing_files=False)
    except Exception as e:fail.append(dict(name='CatBoost',error=str(e)))
    models['LogReg · Platt']=CalibratedClassifierCV(clone(lr),method='sigmoid',cv=cv)
    models['LogReg · isotonic']=CalibratedClassifierCV(clone(lr),method='isotonic',cv=cv)
    models['KNN · Grid Search']=GridSearchCV(scaled(KNeighborsClassifier()),{'kneighborsclassifier__n_neighbors':[3,5,7,9],'kneighborsclassifier__weights':['uniform','distance']},scoring='f1_macro',cv=cv,n_jobs=1)
    models['RF · Random Search']=RandomizedSearchCV(clone(rf),{'max_depth':[3,5,8,None],'min_samples_leaf':[1,2,4]},n_iter=4,scoring='f1_macro',cv=cv,random_state=seed,n_jobs=1)
    try:
        import optuna
        optuna.logging.set_verbosity(optuna.logging.WARNING)
        study=optuna.create_study(direction='maximize',sampler=optuna.samplers.TPESampler(seed=seed))
        def objective(trial):
            c=trial.suggest_float('C',1e-3,100,log=True)
            return float(cross_val_score(scaled(LogisticRegression(C=c,max_iter=1000,random_state=seed)),xt,yt,scoring='f1_macro',cv=cv,n_jobs=1).mean())
        study.optimize(objective,n_trials=12,n_jobs=1)
        models['LogReg · Optuna']=scaled(LogisticRegression(C=study.best_params['C'],max_iter=1000,random_state=seed))
    except Exception as e:fail.append(dict(name='Optuna',error=str(e)[:600]));study=None
    rows=[];fitted={}
    for name,m in models.items():
        try:
            st=time.perf_counter();m.fit(xt,yt);elapsed=time.perf_counter()-st
            # estimator predict is explicit; curves use predict_proba (e.g. SVC may disagree)
            pv=m.predict_proba(xv);predv=np.asarray(m.predict(xv)).reshape(-1)
            st=time.perf_counter();pe=m.predict_proba(xe);prede=np.asarray(m.predict(xe)).reshape(-1);infer=time.perf_counter()-st
            scores=None;importance=[]
            try:
                if name=='CatBoost':
                    # avoid sklearn tag API mismatch in newer sklearn releases
                    scores=[]
                    for tr_i,va_i in cv.split(xt,yt):
                        mm=clone(m).fit(xt[tr_i],yt[tr_i]);scores.append(f1_score(yt[va_i],np.asarray(mm.predict(xt[va_i])).reshape(-1),average='macro'))
                else:scores=cross_val_score(clone(m),xt,yt,scoring='f1_macro',cv=cv,n_jobs=1,error_score='raise') if 'Search' not in name else m.cv_results_['mean_test_score'][m.best_index_:m.best_index_+1]
            except Exception as e:fail.append(dict(name=name+' · CV',error=str(e)[:600]))
            try:
                if name=='CatBoost':
                    rng=np.random.default_rng(seed);base=f1_score(yv,predv,average='macro');importance=[]
                    for j,f in enumerate(features):
                        vals=[]
                        for _ in range(5):
                            xx=xv.copy();xx[:,j]=rng.permutation(xx[:,j]);vals.append(base-f1_score(yv,np.asarray(m.predict(xx)).reshape(-1),average='macro'))
                        importance.append(dict(name=f,value=float(np.mean(vals)),std=float(np.std(vals))))
                else:
                    vi=permutation_importance(m,xv,yv,scoring='f1_macro',n_repeats=5,random_state=seed,n_jobs=1)
                    importance=[dict(name=f,value=float(v),std=float(s)) for f,v,s in zip(features,vi.importances_mean,vi.importances_std)]
            except Exception as e:fail.append(dict(name=name+' · permutation',error=str(e)[:600]))
            rows.append(dict(name=name,validation=evaluate_numpy(yv,pv,predv,prior=prior),test=evaluate_numpy(ye,pe,prede,prior=prior),train_seconds=elapsed,train_rows=len(yt),inference_seconds=infer,inference_rows=len(ye),cv_scores=scores,feature_importance=importance,note='Permutation importance на validation. CV: train only.' if 'Search' not in name and 'Optuna' not in name else 'Подбор CV на train; CV результата подбора не является независимой оценкой.'))
            fitted[name]=m;print(name,rows[-1]['validation']['metrics']['f1_macro'])
        except Exception as e:fail.append(dict(name=name,error=str(e)[:600]));print('Failed',name,e)
    best=max((r for r in rows if not r['name'].startswith('Baseline')),key=lambda r:r['validation']['metrics']['f1_macro']);m=fitted[best['name']]
    # Learning curve and validation curve on training data only
    diagnostics={};sizes,ts,vs=learning_curve(clone(lr),xt,yt,cv=cv,train_sizes=[.35,.55,.75,1.],scoring='f1_macro',n_jobs=1,shuffle=True,random_state=seed)
    diagnostics['learning_curve']=[dict(x=int(a),train=float(b.mean()),validation=float(c.mean()),std=float(c.std())) for a,b,c in zip(sizes,ts,vs)]
    grid=[.001,.01,.1,1,10,100];a,b=validation_curve(clone(lr),xt,yt,param_name='logisticregression__C',param_range=grid,cv=cv,scoring='f1_macro',n_jobs=1)
    diagnostics['validation_curve']=[dict(x=v,train=float(t.mean()),validation=float(s.mean()),std=float(s.std())) for v,t,s in zip(grid,a,b)]
    # PCA fit on train, decision surface on first 2 PCA coordinates; diagnostic model explicitly refit in 2D
    scaler=StandardScaler().fit(xt);pca=PCA(n_components=2).fit(scaler.transform(xt));z=pca.transform(scaler.transform(xt));zt=pca.transform(scaler.transform(xe))
    gx=np.linspace(z[:,0].min()-.5,z[:,0].max()+.5,35);gy=np.linspace(z[:,1].min()-.5,z[:,1].max()+.5,35);xx,yy=np.meshgrid(gx,gy);gridxy=np.c_[xx.ravel(),yy.ravel()]
    surfaces={}
    for name in ['Logistic Regression','Decision Tree','KNN','SVM RBF','Random Forest']:
        if name in fitted:
            dm=clone(fitted[name]).fit(z,yt);surfaces[name]=dm.predict(gridxy).tolist()
    diagnostics['decision_boundary']=dict(x=gx,y=gy,surfaces=surfaces,points=[dict(x=a,y=b,label=int(c)) for (a,b),c in zip(zt,ye)])
    # PDP and ICE for best model, class 1, validation only
    i=int(np.argmax([abs(a['value']) for a in best['feature_importance']])) if best['feature_importance'] else 0; xs=np.linspace(xt[:,i].min(),xt[:,i].max(),20);ice=[]
    for q in xs:
        x=xv.copy();x[:,i]=q;ice.append(m.predict_proba(x)[:,1])
    diagnostics['pdp_ice']=dict(feature=features[i],target=classes[1],rows=[dict(x=float(q),mean=float(np.mean(v)),**{f'ice{j}':float(v[j]) for j in range(min(8,len(v)))}) for q,v in zip(xs,ice)])
    # simple pairwise correlation + sample errors, no raw large data
    diagnostics['correlation']=dict(features=features,matrix=np.corrcoef(xt,rowvar=False))
    yp=np.asarray(m.predict(xe)).reshape(-1);pp=m.predict_proba(xe);diagnostics['errors']=[dict(actual=classes[int(a)],predicted=classes[int(b)],confidence=float(p.max()),features=dict(zip(features,x.tolist()))) for a,b,p,x in zip(ye,yp,pp,xe) if a!=b]
    # Fixed-model bootstrap on test: descriptive IID intervals, not a model-selection criterion.
    rng=np.random.default_rng(seed);yp=np.asarray(m.predict(xe)).reshape(-1);boot=[]
    for _ in range(500):
        ix=rng.integers(0,len(ye),len(ye));boot.append(f1_score(ye[ix],yp[ix],average='macro',labels=list(range(k)),zero_division=0))
    diagnostics['bootstrap']={'metric':'f1_macro','n':len(ye),'replicates':500,'lo':float(np.quantile(boot,.025)),'hi':float(np.quantile(boot,.975)),'values':boot}
    if study is not None:diagnostics['optuna']=[{'x':t.number,'score':float(t.value)} for t in study.trials if t.value is not None]
    # optional SHAP on a small validation set; error is reported rather than fabricated
    try:
        import shap
        # exact SHAP (four numeric features), class chosen explicitly
        expl=shap.Explainer(lambda x:m.predict_proba(x)[:,1],shap.maskers.Independent(xt[:30]),algorithm='exact');sv=expl(xv[:20]);diagnostics['shap']=dict(target=classes[1],features=features,values=sv.values,base_values=sv.base_values,data=xv[:20])
    except Exception as e:fail.append(dict(name='SHAP diagnostic',error=str(e)[:600]))
    path=root/'models'/'classification'/'iris'/'lab_best.joblib';path.parent.mkdir(parents=True,exist_ok=True);
    try:joblib.dump(m,path)
    except Exception as e:fail.append(dict(name='Model serialization',error=str(e)[:600]))
    report=dict(task='iris',kind='multiclass',classes=classes,split_counts={'train':np.bincount(yt,minlength=k),'validation':np.bincount(yv,minlength=k),'test':np.bincount(ye,minlength=k)},models=rows,failed=fail,best_model=best['name'],selection_metric='f1_macro',source='sklearn.datasets.load_iris',split_note='60/20/20 stratified; CV 3-fold на train. Отдельный seed 42, результаты могут отличаться от исходной вкладки.',diagnostics=diagnostics,notes=['Лучший алгоритм выбран на validation, test только для оценки.','ROC/PR/AP из 201 бина, OvO exact; точечные метрики используют predict().','Калибровка top-label на max probability; Brier = сумма квадратов по классам.','Learning / validation curves: Logistic Regression; границы решений — отдельные 2D-модели на PCA.','Wilson CI для accuracy предполагает IID; bootstrap fixed model on test, не учитывает uncertainty подбора.','Версии среды: '+__import__('sklearn').__version__+' (scikit-learn), '+np.__version__+' (NumPy).'])
    write_report(root,'iris',report);return report
