"""Install CPU packages at image build time for the driver, executors and API."""
import argparse
from pathlib import Path
import re
import subprocess
import sys

# Use the same version constraints as the driver, without installing
# Jupyter, a second copy of Spark, or the database client on the executors.
WORKER_PACKAGES = (
    "numpy", "pandas", "scipy", "pyarrow", "fastparquet", "scikit-learn",
    "lightgbm", "statsmodels", "prophet", "meteostat", "imbalanced-learn", "joblib",
)
CPU_INDEX = "https://download.pytorch.org/whl/cpu"
TORCH = "torch==2.14.1+cpu"


def worker_requirements(requirements: Path) -> list[str]:
    # The complete requirements file cannot be used with pip -c because it
    # contains extras (uvicorn[standard]). Select the shared packages only.
    specs = {}
    for line in requirements.read_text(encoding="utf-8").splitlines():
        spec = line.partition("#")[0].strip()
        name = re.split(r"[<>=!~\s]", spec, maxsplit=1)[0].lower()
        if name in WORKER_PACKAGES:
            specs[name] = spec
    missing = set(WORKER_PACKAGES) - specs.keys()
    if missing:
        raise ValueError(f"Missing Spark dependencies in {requirements}: {sorted(missing)}")
    return [specs[name] for name in WORKER_PACKAGES]


def install(target: str, requirements: Path) -> None:
    def pip(*args: str) -> None:
        subprocess.run([sys.executable, "-m", "pip", "install", *args], check=True)

    pip("--upgrade", "pip")
    if target == "spark":
        pip(*worker_requirements(requirements))
    else:
        pip("--requirement", str(requirements))

    # CPU-only deployment. Avoid pulling GPU runtimes through the boosters.
    pip("--no-deps", "xgboost>=2.0", "catboost>=1.2")
    if target != "api":
        options = ("--force-reinstall", "--no-deps") if target == "ml" else ()
        pip("--extra-index-url", CPU_INDEX, *options, TORCH)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", choices=("spark", "ml", "api"))
    parser.add_argument("requirements", type=Path)
    args = parser.parse_args()
    install(args.target, args.requirements)
