FROM python:3.12-slim-bookworm AS emergency-topology
WORKDIR /build
COPY scripts/export_emergency_topology.py ./scripts/
COPY simulation/traffic/network/nagpur.net.xml ./simulation/traffic/network/
COPY frontend/public/data/traffic_roads.geojson ./frontend/public/data/
RUN python scripts/export_emergency_topology.py

# Stage 1: Build React frontend
FROM node:24-bookworm-slim AS frontend-builder

WORKDIR /build/frontend

COPY frontend/package*.json ./

RUN npm ci

COPY frontend/ ./

# Shared settings (city, module switches, default look) read by vite.config.ts.
COPY config/ /build/config/

# Which settings file to build with, relative to the project root. On Render, set the
# URBANTWIN_CONFIG environment variable; Render passes it to the build as this ARG.
ARG URBANTWIN_CONFIG=config/urbantwin.json

COPY --from=emergency-topology /build/frontend/public/data/emergency/topology.json ./public/data/emergency/topology.json

RUN npm run build


# Stage 2: Production backend
FROM python:3.12-slim-bookworm

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    OMP_NUM_THREADS=1 \
    OPENBLAS_NUM_THREADS=1 \
    MKL_NUM_THREADS=1 \
    NUMEXPR_NUM_THREADS=1 \
    TRAFFIC_INFERENCE_THREADS=1 \
    PORT=8000

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/*

COPY backend/requirements.txt /tmp/requirements.txt

RUN python -m pip install --upgrade pip \
    && python -m pip install -r /tmp/requirements.txt

COPY backend/ ./backend/
COPY ai_engine/ ./ai_engine/
COPY config/ ./config/

# The backend must read the same settings file the frontend was built with.
ARG URBANTWIN_CONFIG=config/urbantwin.json
ENV URBANTWIN_CONFIG=${URBANTWIN_CONFIG}
COPY models/traffic/ ./models/traffic/
COPY simulation/traffic/network/nagpur.net.xml ./simulation/traffic/network/nagpur.net.xml

COPY --from=frontend-builder \
    /build/frontend/dist ./frontend/dist

RUN useradd --create-home appuser

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=10s --start-period=30s \
    CMD python -c "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:' + os.environ.get('PORT', '8000') + '/api/v1/health', timeout=5)"

CMD ["sh", "-c", "exec python -m uvicorn backend.app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
