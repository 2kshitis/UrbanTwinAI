# UrbanTwinAI API Reference

## Framework

FastAPI with JSON responses.

## Core Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /api/v1/health | Service health |
| GET | /api/v1/info | Project information |
| GET | /api/v1/city | Pilot city metadata |
| GET | /api/v1/modules | Module information |

## Traffic Intelligence Endpoints

Base path: /api/v1/traffic/ai

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /status | Model status |
| GET | /performance | Model evaluation |
| GET | /scenarios | Available scenarios |
| GET | /forecast | Traffic forecasts |
| GET | /road | Individual road forecast |

## Supported Scenarios

- early_morning
- morning_rush
- afternoon
- evening_rush
- night
- variable_demand

## Forecast Parameters

| Parameter | Default | Description |
|---|---|---|
| scenario | morning_rush | Traffic scenario |
| minute | 60 | Simulation minute |

Valid forecast minutes: 1 through 235.

The replay dataset extends to minute 240,
with a five-minute prediction horizon.

## Example Requests

Local Docker deployment:

    curl http://localhost:8080/api/v1/health

    curl http://localhost:8080/api/v1/traffic/ai/status

    curl "http://localhost:8080/api/v1/traffic/ai/forecast?scenario=morning_rush&minute=60"

Individual road:

    curl "http://localhost:8080/api/v1/traffic/ai/road?scenario=morning_rush&minute=60&road_id=-1010142317%230"

## HTTP Status Codes

| Code | Meaning |
|---|---|
| 200 | Successful response |
| 400 | Invalid scenario or forecast boundary |
| 422 | Invalid or missing request parameters |
| 503 | Service execution failure |

Missing road observations may return HTTP 200
with an unavailable prediction status.

## Interactive API Documentation

Local Swagger UI:

http://localhost:8080/docs

OpenAPI schema:

http://localhost:8080/openapi.json

## Data Interpretation

API predictions are based on SUMO simulation replay.

They must not be interpreted as live traffic
observations or validated real-world forecasts.

## Night-time forecast policy

For the `night` replay scenario, forecasts use the current class when the forest’s highest score is below 0.5. The `prediction_source` field identifies `persistence` or `model`. The `class_probabilities` and `model_probability` fields remain uncalibrated forest scores, including when the selected class comes from persistence. A local explanation describes the forest score for that selected class and does not explain the persistence decision. These results use simulated data.
