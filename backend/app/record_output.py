import json
from datetime import timezone

from .models import ActivityRecord
from .schemas import ActivityRecordOut


def _loads_list(value: str) -> list[str]:
    if not value:
        return []
    try:
        data = json.loads(value)
        return data if isinstance(data, list) else []
    except json.JSONDecodeError:
        return []


def to_record_out(record: ActivityRecord) -> ActivityRecordOut:
    return ActivityRecordOut(
        id=record.id,
        activity_title=record.activity_title,
        activity_tags=_loads_list(record.activity_tags),
        activity_steps=_loads_list(record.activity_steps),
        activity_question=record.activity_question,
        record_prompt=record.record_prompt,
        mood=record.mood,
        one_line_note=record.one_line_note,
        ai_memory=record.ai_memory,
        created_at=record.created_at.replace(tzinfo=timezone.utc) if record.created_at.tzinfo is None else record.created_at,
    )
