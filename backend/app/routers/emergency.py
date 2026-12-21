"""Research-only incident persistence. Disabled unless an operator configures a token."""
import os
import secrets
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal
from fastapi import APIRouter, Header, HTTPException, Depends
from pydantic import BaseModel, Field
from ai_engine.config import city as _city

_SOUTH, _WEST, _NORTH, _EAST = _city()["bounds"]

router = APIRouter(prefix="/api/v1/emergency", tags=["emergency research"])

def authorize(authorization: str = Header(default="")):
    token = os.getenv("EMERGENCY_RESEARCH_TOKEN")
    if not token:
        raise HTTPException(503, "Research persistence disabled")
    if not secrets.compare_digest(authorization.encode(), ("Bearer " + token).encode()):
        raise HTTPException(401, "Unauthorized")

class IncidentInput(BaseModel):
    kind: Literal["Medical", "Fire", "Flood", "Road accident"]
    severity: Literal["Low", "Moderate", "High", "Critical"]
    lat: float = Field(ge=_SOUTH, le=_NORTH)
    lon: float = Field(ge=_WEST, le=_EAST)

def database():
    path = Path(os.getenv("EMERGENCY_DB_PATH", "data/emergency/incidents.sqlite3"))
    conn = None
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(path, timeout=5, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("""CREATE TABLE IF NOT EXISTS incidents (
          id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL,
          severity TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL,
          status TEXT NOT NULL, created_at TEXT NOT NULL, resolved_at TEXT)""")
        conn.commit()
        yield conn
    except (sqlite3.Error, OSError):
        if conn is not None:
            conn.rollback()
        raise HTTPException(503, "Scenario database unavailable")
    finally:
        if conn is not None:
            conn.close()

@router.get("/incidents", dependencies=[Depends(authorize)])
def list_incidents(db=Depends(database)):
    return {"simulation_only": True, "incidents": [dict(r) for r in db.execute("SELECT * FROM incidents ORDER BY id DESC LIMIT 1000")]}

@router.post("/incidents", status_code=201, dependencies=[Depends(authorize)])
def create_incident(item: IncidentInput, db=Depends(database)):
    now = datetime.now(timezone.utc).isoformat()
    cur = db.execute("INSERT INTO incidents(kind,severity,lat,lon,status,created_at) VALUES(?,?,?,?,?,?)",
                     (item.kind,item.severity,item.lat,item.lon,"Open",now))
    row = dict(db.execute("SELECT * FROM incidents WHERE id=?", (cur.lastrowid,)).fetchone())
    db.commit()
    return row

@router.post("/incidents/{incident_id}/resolve", dependencies=[Depends(authorize)])
def resolve_incident(incident_id: int, db=Depends(database)):
    db.execute("UPDATE incidents SET status='Resolved',resolved_at=? WHERE id=? AND status='Open'",
               (datetime.now(timezone.utc).isoformat(),incident_id))
    row = db.execute("SELECT * FROM incidents WHERE id=?", (incident_id,)).fetchone()
    if row is None:
        raise HTTPException(404, "Scenario not found")
    db.commit()
    return dict(row)
