"""Business logic for parsing OTLP/HTTP JSON payloads into LangObs trace events."""

import logging
from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from langobs_server.models.trace_event import TraceEvent
from langobs_server.models.session import Session
from langobs_server.utils.pricing import calculate_cost
from langobs_server.services.trace_service import _serialize_json

logger = logging.getLogger(__name__)

_INPUT_TOKEN_KEYS = ("gen_ai.usage.input_tokens", "gen_ai.usage.prompt_tokens")
_OUTPUT_TOKEN_KEYS = ("gen_ai.usage.output_tokens", "gen_ai.usage.completion_tokens")


def _attrs_to_dict(attributes: list[dict[str, Any]]) -> dict[str, Any]:
    """Flatten an OTLP KeyValue attribute list into a plain dict of Python values."""
    result: dict[str, Any] = {}
    for kv in attributes or []:
        key = kv.get("key")
        value = kv.get("value", {})
        if "stringValue" in value:
            result[key] = value["stringValue"]
        elif "intValue" in value:
            result[key] = int(value["intValue"])
        elif "doubleValue" in value:
            result[key] = value["doubleValue"]
        elif "boolValue" in value:
            result[key] = value["boolValue"]
        elif "arrayValue" in value:
            result[key] = [
                _attrs_to_dict([{"key": "_", "value": v}]).get("_")
                for v in value["arrayValue"].get("values", [])
            ]
        else:
            result[key] = value
    return result


def _first_present(attrs: dict[str, Any], keys: tuple[str, ...]) -> Optional[int]:
    for key in keys:
        if key in attrs and attrs[key] is not None:
            try:
                return int(attrs[key])
            except (TypeError, ValueError):
                return None
    return None


def _nanos_to_datetime(nanos: Optional[str]) -> Optional[datetime]:
    if not nanos:
        return None
    try:
        seconds = int(nanos) / 1_000_000_000
        return datetime.fromtimestamp(seconds, tz=timezone.utc)
    except (TypeError, ValueError):
        return None


def _duration_ms(start_nanos: Optional[str], end_nanos: Optional[str]) -> float:
    try:
        if start_nanos is None or end_nanos is None:
            return 0.0
        return max(0.0, (int(end_nanos) - int(start_nanos)) / 1_000_000)
    except (TypeError, ValueError):
        return 0.0


async def _get_or_create_session_for_trace(db: AsyncSession, trace_id: str, agent_name: str) -> Session:
    result = await db.execute(select(Session).where(Session.id == trace_id))
    session = result.scalar_one_or_none()
    if session is None:
        session = Session(id=trace_id, agent_name=agent_name, status="active")
        db.add(session)
    return session


async def ingest_otlp_resource_spans(db: AsyncSession, resource_spans: list[dict[str, Any]]) -> int:
    """Parse OTLP/HTTP JSON resourceSpans and ingest each span as a TraceEvent. Returns count ingested."""
    ingested = 0
    sessions_touched: dict[str, Session] = {}

    for resource_span in resource_spans or []:
        resource = resource_span.get("resource", {})
        resource_attrs = _attrs_to_dict(resource.get("attributes", []))
        agent_name = resource_attrs.get("service.name", "otel-agent")

        for scope_span in resource_span.get("scopeSpans", []):
            for span in scope_span.get("spans", []):
                trace_id = span.get("traceId")
                span_id = span.get("spanId")
                if not trace_id or not span_id:
                    continue

                existing = await db.get(TraceEvent, span_id)
                if existing is not None:
                    continue

                if trace_id not in sessions_touched:
                    sessions_touched[trace_id] = await _get_or_create_session_for_trace(db, trace_id, agent_name)

                attrs = _attrs_to_dict(span.get("attributes", []))
                model = attrs.get("gen_ai.request.model")
                tokens_input = _first_present(attrs, _INPUT_TOKEN_KEYS) or 0
                tokens_output = _first_present(attrs, _OUTPUT_TOKEN_KEYS) or 0
                event_type = attrs.get("gen_ai.operation.name") or "llm_call"
                event_name = span.get("name") or event_type

                start_nanos = span.get("startTimeUnixNano")
                end_nanos = span.get("endTimeUnixNano")
                timestamp = _nanos_to_datetime(start_nanos) or datetime.now(timezone.utc)
                duration_ms = _duration_ms(start_nanos, end_nanos)

                cost = 0.0
                if model:
                    cost = calculate_cost(model, tokens_input, tokens_output)

                status_field = span.get("status", {})
                status = "error" if status_field.get("code") == 2 else "success"
                error_message = status_field.get("message")

                event = TraceEvent(
                    id=span_id,
                    session_id=trace_id,
                    parent_event_id=span.get("parentSpanId") or None,
                    event_type=event_type,
                    event_name=event_name,
                    timestamp=timestamp,
                    duration_ms=duration_ms,
                    input_data=_serialize_json(attrs) if attrs else None,
                    output_data=None,
                    model=model,
                    tokens_input=tokens_input,
                    tokens_output=tokens_output,
                    cost_usd=cost,
                    status=status,
                    error_message=error_message,
                    metadata_=None,
                )
                db.add(event)

                session = sessions_touched[trace_id]
                session.total_events = (session.total_events or 0) + 1
                session.total_cost_usd = (session.total_cost_usd or 0.0) + cost
                session.total_tokens_input = (session.total_tokens_input or 0) + tokens_input
                session.total_tokens_output = (session.total_tokens_output or 0) + tokens_output

                ingested += 1

    await db.commit()
    return ingested
