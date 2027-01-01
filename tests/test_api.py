from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

import joblib
import numpy as np
from fastapi import HTTPException

from scripts import main, run_api


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.addCleanup(main.reload_cache)

    def test_model_cache_and_reload(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "model.joblib"
            joblib.dump({"version": 1}, path)
            self.assertEqual(main.load_model(10, str(path)), {"version": 1})
            joblib.dump({"version": 2}, path)
            self.assertEqual(main.load_model(10, str(path)), {"version": 1})
            self.assertEqual(main.reload_cache()["evicted"], 1)
            self.assertEqual(main.load_model(10, str(path)), {"version": 2})

    @patch.object(main, "get_conn")
    def test_predict_never_loads_spark_directory_as_joblib(self, connect):
        conn = connect.return_value
        with TemporaryDirectory() as directory:
            conn.cursor.return_value.fetchone.return_value = {"id": 1, "name": "GBT", "path": directory}
            with self.assertRaises(HTTPException) as error:
                main.predict("classification_flight_delays", main.PredictRequest(features=[1.0]))
        self.assertEqual(error.exception.status_code, 404)
        conn.close.assert_called_once()

    @patch.object(main, "get_conn")
    def test_classification_prediction_is_logged(self, connect):
        conn = connect.return_value
        cursor = conn.cursor.return_value
        cursor.fetchone.return_value = {"id": 7, "name": "RF", "path": "rf.joblib"}
        model = Mock()
        model.predict_proba.return_value = np.array([[0.1, 0.9]])
        with patch.object(main, "load_model", return_value=model):
            result = main.predict("classification_iris", main.PredictRequest(features=[1, 2]))
        self.assertEqual(result["prediction"], 1)
        self.assertEqual(result["proba"], [0.1, 0.9])
        self.assertIn("INSERT INTO predictions", cursor.execute.call_args.args[0])
        conn.commit.assert_called_once()
        conn.close.assert_called_once()

    @patch.dict("os.environ", {"DB_USER": "test", "DB_NAME": "test", "DB_PASSWORD": "test"})
    @patch.object(run_api.time, "sleep")
    @patch.object(run_api.psycopg2, "connect")
    def test_database_ready_after_retry(self, connect, sleep):
        conn = Mock()
        connect.side_effect = [run_api.psycopg2.OperationalError("starting"), conn]
        run_api.wait_for_db()
        self.assertEqual(connect.call_count, 2)
        sleep.assert_called_once()
        conn.close.assert_called_once()
