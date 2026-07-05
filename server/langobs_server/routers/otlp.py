"""OTLP/HTTP JSON ingest endpoint — accepts traces exported by any OpenTelemetry SDK."""

import logging
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from langobs_server.database import get_db
from langobs_server.services import otlp_service

logger = logging.getLogger(__name__)

router = APIRouter(tags=["otlp"])


@router.post("/v1/traces")
async def ingest_otlp_traces(
    body: dict[str, Any],
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Ingest an OTLP/HTTP JSON ExportTraceServiceRequest payload.

    Accepts the standard `{"resourceSpans": [...]}` shape produced by OTel SDKs
    configured with OTEL_EXPORTER_OTLP_PROTOCOL=http/json. Maps GenAI semantic
    convention attributes onto LangObs TraceEvent rows, grouping spans into a
    Session keyed by OTLP trace_id.
    """
    resource_spans = body.get("resourceSpans", [])
    await otlp_service.ingest_otlp_resource_spans(db, resource_spans)
    return {}
