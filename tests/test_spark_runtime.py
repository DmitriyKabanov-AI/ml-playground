"""Opt-in distributed smoke test. Run in the ml container, with Spark running."""
import os
import sys
import unittest


@unittest.skipUnless(os.environ.get("RUN_SPARK_INTEGRATION") == "1",
                     "Set RUN_SPARK_INTEGRATION=1 inside the ml container")
class SparkRuntimeTests(unittest.TestCase):
    def test_worker_executes_python_and_sql(self):
        from pyspark.sql import SparkSession

        master = os.environ.get("SPARK_MASTER_URL", "spark://spark-master:7077")
        self.assertTrue(master.startswith("spark://"), master)
        spark = (
            SparkSession.builder.master(master)
            .appName("ml-playground-smoke-test")
            .config("spark.driver.host", "ml")
            .config("spark.driver.bindAddress", "0.0.0.0")
            .config("spark.cores.max", "1")
            .config("spark.executor.cores", "1")
            .config("spark.executor.memory", "512m")
            .config("spark.dynamicAllocation.enabled", "false")
            .config("spark.ui.enabled", "false")
            .config("spark.pyspark.python", "python3")
            .getOrCreate()
        )
        self.addCleanup(spark.stop)
        self.assertEqual(spark.sparkContext.master, master)
        self.assertEqual(spark.range(100, numPartitions=1).count(), 100)
        worker_version = spark.sparkContext.parallelize([1], 1).map(
            lambda _: tuple(__import__("sys").version_info[:2])
        ).collect()
        self.assertEqual(worker_version, [tuple(sys.version_info[:2])])
