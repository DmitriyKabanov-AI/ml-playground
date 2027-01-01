# =====================================================================
#  Один Dockerfile: Jupyter (ml), FastAPI (api), Spark (spark), Next.js (web)
#  Стадия выбирается через `target:` в docker-compose.yml
# =====================================================================


# ---------------------------------------------------------------------
#  STAGE 1: Jupyter + Python ML + PySpark
#
#  python:3.10-slim-bookworm — образ apache/spark:3.5.x основан на
#  Ubuntu 22.04 с Python 3.10. PySpark требует совпадения minor-версии
#  Python на driver и executor.
#
#  bookworm (Debian 12) — в trixie (Debian 13) нет openjdk-17,
#  а Spark 3.5.x не поддерживает Java 21.
#
#  torch, xgboost, catboost ставятся отдельно — их PyPI-метаданные
#  включают nvidia-* колёса (~1.6 GB), нужные только для GPU. На CPU
#  они мертвы. Ставим с --no-deps, чтобы не тащить.
# ---------------------------------------------------------------------
FROM python:3.10-slim-bookworm AS ml

ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

RUN apt-get update && apt-get install -y --no-install-recommends \
        build-essential \
        git \
        curl \
        libgomp1 \
        openjdk-17-jre-headless \
        procps \
        bash \
    && rm -rf /var/lib/apt/lists/*

ENV JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64
ENV PATH="${JAVA_HOME}/bin:${PATH}"

# В образах python и apache/spark пути к интерпретатору разные.
ENV PYSPARK_PYTHON=python3 \
    PYSPARK_DRIVER_PYTHON=/usr/local/bin/python3

WORKDIR /app

COPY requirements.txt .
COPY spark/install_dependencies.py /tmp/install_dependencies.py
RUN python /tmp/install_dependencies.py ml requirements.txt

# Код проекта и данные подключаются к Jupyter через volume .:/app.
# Не копируем весь репозиторий в образ: это исключает датасеты и кэши из слоя сборки.

EXPOSE 8888

CMD ["sh", "-c", "jupyter lab \
    --ip=0.0.0.0 \
    --port=8888 \
    --no-browser \
    --allow-root \
    --ServerApp.token=${JUPYTER_TOKEN}"]


# ---------------------------------------------------------------------
#  STAGE 2: FastAPI (inference API)
#  Модели НЕ копируем — они приходят через volume
# ---------------------------------------------------------------------
FROM python:3.11-slim AS api

ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    APP_DIR=/app \
    PYTHONPATH=/app

RUN apt-get update && apt-get install -y --no-install-recommends \
        build-essential \
        curl \
        libgomp1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt .
COPY spark/install_dependencies.py /tmp/install_dependencies.py
RUN python /tmp/install_dependencies.py api requirements.txt

COPY scripts/ ./scripts/

EXPOSE 8000

CMD ["python", "/app/scripts/run_api.py"]


# ---------------------------------------------------------------------
#  STAGE 3: общий образ Spark Master, Worker и History Server
# ---------------------------------------------------------------------
FROM apache/spark:3.5.3-scala2.12-java17-python3-ubuntu AS spark

USER root
ENV PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

RUN apt-get update && apt-get install -y --no-install-recommends \
        python3-pip \
        python3-dev \
        build-essential \
        libgomp1 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt spark/install_dependencies.py /tmp/
RUN python3 /tmp/install_dependencies.py spark /tmp/requirements.txt

USER spark

# ---------------------------------------------------------------------
#  STAGE 4: сборка фронта (Next.js static export → out/)
# ---------------------------------------------------------------------
FROM node:20-alpine AS web-build

WORKDIR /app

# Retain the existing lock when available; sync it to package.json before npm ci.
# package*.json also permits a first build when no lock is present.
COPY frontend/package*.json ./
RUN npm install --package-lock-only --ignore-scripts --no-audit --no-fund \
    && npm ci --no-audit --no-fund

COPY frontend/ ./

RUN mkdir -p public/artifacts public/models

RUN npm run build


# ---------------------------------------------------------------------
#  STAGE 5: раздача статики через nginx
# ---------------------------------------------------------------------
FROM nginx:alpine AS web

COPY --from=web-build /app/out /usr/share/nginx/html
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
