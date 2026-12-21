from pathlib import Path
from fastapi.staticfiles import StaticFiles
from datetime import datetime, timezone
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from ai_engine.config import city as configured_city, module_enabled, settings

app = FastAPI(
    title="UrbanTwin AI",
    description="AI-powered Smart City Digital Twin Platform",
    version="0.1.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=False,
    allow_methods=["GET"],
    allow_headers=["*"],
)

# Module key -> display name. Switch modules on or off in config/urbantwin.json.
MODULES = {
    "digital_twin": "3D Digital Twin",
    "traffic": "Traffic Intelligence",
    "environment": "Environmental AI",
    "flood": "Flood Risk Prediction",
    "energy": "Energy Intelligence",
    "satellite": "Satellite Intelligence",
    "emergency": "Emergency Response",
    "agentic": "Agentic AI",
}


@app.get("/api/v1/info")
def home():
    return {
        "project": "UrbanTwin AI",
        "version": "0.1.0",
        "status": "Operational",
        "message": "Welcome to UrbanTwin AI"
    }


@app.get("/api/v1/health")
def health():
    return {
        "status": "healthy",
        "service": "UrbanTwin AI Backend",
        "timestamp": datetime.now(timezone.utc).isoformat()
    }


@app.get("/api/v1/city")
def city():
    c = configured_city()
    return {key: c[key] for key in ("name", "state", "country", "latitude", "longitude", "timezone", "studyArea")}


@app.get("/api/v1/modules")
def modules():
    return {
        "modules": [
            {"key": key, "name": name, "status": "research prototype"}
            for key, name in MODULES.items() if module_enabled(key)
        ]
    }


@app.get("/api/v1/config")
def config():
    return settings()


# Always on: shared cross-module scenario and exposure endpoints.
from backend.app.routers.urban_intelligence import router as urban_intelligence_router
app.include_router(urban_intelligence_router)

# The forecast model is trained on one city's road network; switch it off for other cities.
if module_enabled("traffic") and module_enabled("traffic_ai"):
    from backend.app.routers.traffic_ai import router as traffic_ai_router
    app.include_router(traffic_ai_router)

if module_enabled("flood"):
    from backend.app.routers.flood import router as flood_router
    app.include_router(flood_router)

if module_enabled("environment"):
    from backend.app.routers.environment import router as environment_router
    app.include_router(environment_router)

if module_enabled("energy"):
    from backend.app.routers.energy import router as energy_router
    app.include_router(energy_router, prefix="/api/v1")

if module_enabled("emergency"):
    from backend.app.routers.emergency import router as emergency_router
    app.include_router(emergency_router)

if module_enabled("agentic"):
    from backend.app.routers.agentic import router as agentic_router
    app.include_router(agentic_router)

# Serve the production React frontend.
FRONTEND_DIST = (
    Path(__file__).resolve().parents[2]
    / "frontend"
    / "dist"
)

if FRONTEND_DIST.is_dir():
    app.mount(
        "/",
        StaticFiles(
            directory=str(FRONTEND_DIST),
            html=True
        ),
        name="frontend"
    )
