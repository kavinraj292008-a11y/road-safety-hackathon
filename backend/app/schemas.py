"""Pydantic response schemas for the RoadRisk AI API."""
from typing import Any, Dict, List, Optional
from pydantic import BaseModel

class Health(BaseModel):
    status: str
    engine_version: Optional[str] = None
    data_files: Dict[str, bool]
    missing: List[str]
    map_layers_available: List[str]

class Recommendation(BaseModel):
    intervention: str
    categories: List[str]
    evidence_level: str          # Documented | Indicated | Hypothesis | n/a
    evidence: str
    source: str
    confidence: str
    caveat: str

class DistrictRow(BaseModel):
    district_id: str
    district: str
    priority_rank: int
    priority_score: float
    priority_band: str
    rank_min: int
    rank_max: int
    confidence_level: str
    mean_annual_deaths: Optional[float] = None
    accidents_2023: Optional[int] = None
    deaths_2023: Optional[int] = None
    rate_per_100: Optional[float] = None
    severity_vs_state: Optional[str] = None
    trend_recent_pct: Optional[float] = None
    hotspots_total: Optional[int] = None
    hotspots_funded: Optional[int] = None
    helmet_share_pct: Optional[float] = None
    access_gap_pct: Optional[float] = None

class DistrictList(BaseModel):
    total: int
    limit: int
    offset: int
    items: List[DistrictRow]

class DistrictDetail(BaseModel):
    summary: DistrictRow
    explanation: str
    confidence_notes: Optional[str] = None
    dimension_percentiles: Dict[str, Optional[float]]
    evidence: Dict[str, Any]
    series: Dict[str, Any]
    hotspots: Dict[str, Any]
    helmet: Dict[str, Any]
    infrastructure: Dict[str, Any]
    blackspots: List[Dict[str, Any]]
    recommendations: List[Recommendation]
    data_notes: List[str]

class Paged(BaseModel):
    total: int
    limit: int
    offset: int
    items: List[Dict[str, Any]]
