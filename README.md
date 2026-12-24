# UrbanTwinAI

### AI-Powered Urban Digital Twin

UrbanTwinAI is an intelligent urban simulation and
predictive analytics platform designed to support
data-driven city planning and sustainable urban
development.

Nagpur, Maharashtra, India serves as the pilot city.

## Live Demonstration

[Open UrbanTwinAI](https://urbantwinai.samyakdhawale.me)

## Project Overview

UrbanTwinAI combines geospatial visualization,
traffic simulation, machine learning and scalable
backend services within a unified digital twin.

The implemented traffic intelligence module
predicts road-level congestion five minutes ahead
using simulated traffic observations.

## Key Features

- 3D Nagpur digital twin with inspectable buildings, landmarks, elevation, solar position and distance measurement
- Six SUMO traffic scenarios with five-minute congestion forecasting, replay and explainability
- Regional modeled air quality and weather, with source and spatial-resolution limits shown in the interface
- Hypothetical flood susceptibility, road exposure screening and scenario route comparisons
- Rooftop solar capacity scenarios, ranked zones and CSV export
- Satellite research layers for vegetation, surface temperature, land cover and change screening
- Emergency scenario tools with mapped facility proximity and simulated route comparisons
- Cross-workspace search and related-module navigation
- FastAPI services, container deployment and GitHub Actions regression workflows

## Regional environmental visualization

The 3D explorer includes regional modeled air quality, pollutant trends, weather indicators and a north-up wind-origin compass. Weather uses Open-Meteo with a MET Norway fallback; a direct live response from Nagpur was checked on 2026-12-13, while sustained availability and end-to-end fallback behavior are not established. These are regional model outputs, not street-level measurements or station observations.

## Engineering Highlights

| Metric | Result |
|---|---:|
| Consolidated traffic records | 1,247,287 |
| Supervised learning records | 676,479 |
| Replay records | 603,301 |
| Simulation runs | 13 |
| Simulation hours | 50 |
| Traffic scenarios | 6 |
| AI input features | 56 |
| Forecast horizon | 5 minutes |
| Independent simulation test accuracy | 83.86% |
| Independent test Macro F1 | 70.46% |
| Current CI validation | [GitHub Actions](https://github.com/samyak1hub/UrbanTwinAI/actions) |

The forecast API currently loads the Random Forest `2.0.0-candidate` from [models/traffic/manifest.json](models/traffic/manifest.json). Its seed-2027 evaluation covers 342,413 held-out SUMO records and reports 83.06% accuracy and 67.09% Macro F1, compared with 81.94% accuracy and 63.68% Macro F1 for persistence. The headline figures above are the earlier LightGBM independent test on seed 2026, so they describe a prior baseline rather than the current API artifact. Neither evaluation establishes real-world forecasting accuracy. See the [traffic model card](docs/TRAFFIC_MODEL_CARD.md) and [candidate quality gate](docs/TRAFFIC_MODEL_QUALITY_GATE.md).

## Performance Benchmarks

Controlled local Docker environment:

- CPU allocation: 1 CPU
- Memory allocation: 512 MiB
- Tested concurrency: 10 workers
- Mixed workload throughput: 35.23 requests/second
- Mixed workload average latency: 275 ms
- Uncached average latency: approximately 791 ms
- Recorded peak memory: 394.43 MiB
- Request success rate: 100% in final validation runs

See the performance report for methodology
and benchmark limitations.

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite |
| Geospatial visualization | MapLibre |
| Backend | Python, FastAPI |
| Machine learning | LightGBM, scikit-learn |
| Simulation | Eclipse SUMO |
| Data processing | NumPy, Pandas, PyArrow |
| Storage | Apache Parquet |
| Deployment | Docker, Render |
| Testing | pytest, Playwright, GitHub Actions |
| CI | GitHub Actions |

## System Architecture

Urban road network
    -> SUMO traffic simulation
    -> Data preprocessing
    -> Feature engineering
    -> LightGBM model
    -> Optimized inference engine
    -> FastAPI services
    -> Interactive digital twin dashboard

## Quick Start

Clone the repository:

    git clone https://github.com/samyak1hub/UrbanTwinAI.git
    cd UrbanTwinAI

Build the Docker image:

    docker build -t urbantwinai:latest .

Run the application:

    docker run --rm -p 8080:8000 urbantwinai:latest

Open:

http://localhost:8080

## API Documentation

Interactive Swagger documentation:

http://localhost:8080/docs

## Automated Testing

Install development dependencies:

    python -m pip install -r requirements-dev.txt

Execute regression tests:

    python -m pytest -v

The repository CI workflows validate backend behavior, frontend lint and TypeScript, production builds, Docker startup, and browser regressions. The exact checks vary by change; use the [current GitHub Actions runs](https://github.com/samyak1hub/UrbanTwinAI/actions) for the latest result.

[View testing methodology and evidence](docs/TESTING.md)

## Technical Documentation

- [Traffic Architecture](docs/TRAFFIC_ARCHITECTURE.md)
- [AI Model Card](docs/TRAFFIC_MODEL_CARD.md)
- [Performance Report](docs/TRAFFIC_PERFORMANCE.md)
- [Frontend Performance](docs/FRONTEND_PERFORMANCE.md)
- [API Reference](docs/TRAFFIC_API.md)
- [External Benchmark Study](docs/TRAFFIC_EXTERNAL_BENCHMARK.md)
- [Automated Testing](docs/TESTING.md)
- [Deploy to Render or Vercel (step by step)](DEPLOY.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
- [Adding a City (and the synthetic demo pack)](docs/ADDING_A_CITY.md)
- [Benchmark Evidence](docs/benchmarks/)
- [v1.0 Release Readiness Checkpoint](docs/V1_RELEASE_READINESS.md)

## Development Roadmap

| Module | Status |
|---|---|
| Urban digital twin foundation | Implemented research prototype for Nagpur |
| Traffic AI intelligence | Simulation-trained forecasting and replay; real-world forecasting is not validated |
| Environmental intelligence | Regional modeled air quality and weather; not street-level observations |
| Flood intelligence | Research prototype for susceptibility, circular exposure screening and scenario routing; no validated flood forecast |
| Energy intelligence | Research prototype for rooftop scenarios, loaded-footprint capacity mapping, ranked zones and CSV export |
| Satellite intelligence | Research prototype for NDVI, surface temperature, historical land cover and change screening |
| Emergency response intelligence | Research prototype for mapped facility proximity and simulated routes; not dispatch or service coverage |
| Agentic and cross-module intelligence | Research prototype for evidence-limited coordination; no autonomous external actions |

## Research and Validation

An external benchmarking study using published
Nagpur traffic measurements has been completed.

The model is trained and evaluated using SUMO
simulated traffic. Real-world forecasting accuracy
has not been established.

Simulation calibration and further external
validation remain future research objectives.

UrbanTwinAI is a research and engineering prototype,
not an operational traffic control system.

## Developer

Samyak Dhawale

AI/ML and software development project.

[GitHub Profile](https://github.com/samyak1hub)

### Energy intelligence validation

- Spatial explorer: select Rooftop solar capacity, inspect a building, enable ranked zones, click an exposed zone and export CSV. Check that building selection still works and disabling the overlay removes zones and popups.
- Energy dashboard: run residential and commercial scenarios, verify hourly balance, forecast/replay labels and error recovery.
- Capacity maps use 50% usable footprint and 200 Wp/m². Rankings cover loaded footprints in approximate 500 m cells, not the entire city. No structural, shading or grid suitability assessment is provided.
- Browser regression and runtime performance must be checked separately from CI.
