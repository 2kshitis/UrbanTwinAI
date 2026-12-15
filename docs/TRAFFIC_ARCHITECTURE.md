# UrbanTwinAI Traffic Intelligence Architecture

## Overview

AI-powered urban digital twin for Nagpur, Maharashtra.

## System Architecture

```mermaid
flowchart TD
    A[Urban Road Network] --> B[SUMO Simulation]
    B --> C[Traffic Dataset]
    C --> D[Feature Engineering]
    D --> E[Model Training]
    E --> F[Random Forest 2.0 Candidate]
    C --> G[Replay Dataset]
    G --> H[Parquet Storage]
    F --> I[Inference Engine]
    H --> I
    I --> J[Forecast Cache]
    J --> K[FastAPI Backend]
    K --> L[React Dashboard]
    L --> M[MapLibre Visualization]
```

## Data Layer

- 13 simulation runs
- Six traffic demand scenarios
- 50 simulated traffic hours
- 1,247,287 consolidated traffic records
- 676,479 supervised learning records
- 603,301 inference replay records

## AI Layer

- Random Forest 2.0 candidate loaded from the traffic model manifest
- 56 input features
- Five-minute forecast horizon
- Four congestion classes

## Inference Layer

- Minute-based Parquet row groups
- Zstandard compression
- Bounded replay caching
- Thread-safe model execution
- Serialized forecast caching
- Optimized row processing

## Backend Layer

FastAPI provides traffic forecasts, road-level
predictions, model metadata and performance metrics.

## Frontend Layer

- Interactive MapLibre traffic visualization
- Traffic scenario selection
- Simulation timeline controls
- Current and predicted congestion
- Road-level probability inspection
- Emerging congestion hotspots
- Model performance information

## Deployment Layer

Multi-stage Docker build with React and Python.

Tested resource allocation:

- 1 CPU
- 512 MiB memory
- 10 concurrent workers

## Validation Boundary

Traffic observations are simulation-based.
Real-world forecasting accuracy is not established.
