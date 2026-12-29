from __future__ import annotations

import json
import os
from datetime import timezone
from typing import Annotated

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select, delete
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError

from .ai_service import creative_activity, create_memory, recommend_activity, help_write_note, HelpWriteUnavailable
from .database import initialize_database, get_db
from .accounts import CurrentUser, router
from .models import ActivityRecord, UserSubmission
from .schemas import ActivityCard, ActivityContext, ActivityRecordOut, CreateRecordRequest, HelpWriteRequest, HelpWriteResponse, UpdateMemoryRequest, CreateManualMemoryRequest

load_dotenv()

initialize_database()

app = FastAPI(title="玩悟精灵 Wanwu Sprites API", version="0.1.0")

app.include_router(router)

origins = [origin.strip() for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DbSession = Annotated[Session, Depends(get_db)]


@app.get("/health")
def health(db: DbSession) -> dict[str, str]:
    db.execute(select(ActivityRecord.id).limit(1))
    return {"status": "ok", "database": "ok"}


@app.post("/api/activity/recommend", response_model=ActivityCard)
def recommend(context: ActivityContext) -> ActivityCard:
    try:
        return recommend_activity(context)
    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error


@app.post("/api/activity/creative")
def creative(context: ActivityContext, user: CurrentUser) -> ActivityCard:
    try:
        return creative_activity(context)
    except HelpWriteUnavailable as error:
        raise HTTPException(503, str(error)) from error
    except Exception as error:
        raise HTTPException(502, "AI 新玩法暂不可用或未通过检查，请重试或抽精选卡。") from error


@app.post("/api/notes/help-write", response_model=HelpWriteResponse)
def help_write(payload: HelpWriteRequest, user: CurrentUser) -> HelpWriteResponse:
    try:
        return help_write_note(payload)
    except HelpWriteUnavailable as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except Exception as error:
        raise HTTPException(
            status_code=502, detail="AI 帮写暂时不可用，原文已保留，请稍后重试。"
        ) from error


@app.post("/api/records", response_model=ActivityRecordOut)
def create_record(payload: CreateRecordRequest, db: DbSession, user: CurrentUser) -> ActivityRecordOut:
    return _save_record(payload, db, user.id)


def _owned_record(db: Session, user_id: int, record_id: int):
    return db.scalar(select(ActivityRecord).filter_by(id=record_id, user_id=user_id))


def _save_record(payload: CreateRecordRequest, db: Session, user_id: int, memory_text: str | None = None) -> ActivityRecordOut:
    if payload.request_id:
        submission = db.get(UserSubmission, (user_id, payload.request_id))
        if submission:
            return _to_record_out(_owned_record(db, user_id, submission.record_id))

    memory = memory_text if memory_text is not None else create_memory(
        activity_title=payload.activity.title,
        mood=payload.mood,
        one_line_note=payload.one_line_note.strip(),
        activity_steps=payload.activity.steps,
        record_prompt=payload.activity.record_prompt,
    )

    record = ActivityRecord(
        user_id=user_id,
        activity_title=payload.activity.title,
        activity_tags=json.dumps(payload.activity.tags, ensure_ascii=False),
        activity_steps=json.dumps(payload.activity.steps, ensure_ascii=False),
        activity_question=payload.activity.question,
        record_prompt=payload.activity.record_prompt,
        mood=payload.mood,
        one_line_note=payload.one_line_note.strip(),
        ai_memory=memory,
    )
    db.add(record)
    try:
        db.flush()
        if payload.request_id:
            db.add(UserSubmission(user_id=user_id, request_id=payload.request_id, record_id=record.id))
        db.commit()
    except IntegrityError:
        db.rollback()
        submission = db.get(UserSubmission, (user_id, payload.request_id)) if payload.request_id else None
        if submission is None:
            raise
        return _to_record_out(_owned_record(db, user_id, submission.record_id))
    db.refresh(record)
    return _to_record_out(record)


@app.post("/api/records/manual", response_model=ActivityRecordOut)
def create_manual_memory(payload: CreateManualMemoryRequest, db: DbSession, user: CurrentUser) -> ActivityRecordOut:
    record_payload = CreateRecordRequest(
        request_id=payload.request_id,
        activity=ActivityCard(
            title=payload.title, tags=[], intro="", steps=[], question="",
            record_prompt="", sprite_tip="",
        ),
        mood="",
        one_line_note="",
    )
    return _save_record(record_payload, db, user.id, memory_text=payload.memory)


@app.delete("/api/records/{record_id}", status_code=204)
def delete_record(record_id: int, db: DbSession, user: CurrentUser) -> Response:
    record = _owned_record(db, user.id, record_id)
    if record is not None:
        db.execute(delete(UserSubmission).where(UserSubmission.record_id == record_id))
        db.delete(record)
        db.commit()
    return Response(status_code=204)


@app.patch("/api/records/{record_id}/memory", response_model=ActivityRecordOut)
def update_memory(record_id: int, payload: UpdateMemoryRequest, db: DbSession, user: CurrentUser) -> ActivityRecordOut:
    record = _owned_record(db, user.id, record_id)
    if record is None:
        raise HTTPException(status_code=404, detail="找不到这条记忆，请刷新后重试。")
    record.ai_memory = payload.ai_memory
    db.commit()
    db.refresh(record)
    return _to_record_out(record)


@app.get("/api/records", response_model=list[ActivityRecordOut])
def list_records(db: DbSession, user: CurrentUser) -> list[ActivityRecordOut]:
    records = db.scalars(select(ActivityRecord).where(ActivityRecord.user_id == user.id).order_by(ActivityRecord.created_at.desc(), ActivityRecord.id.desc())).all()
    return [_to_record_out(record) for record in records]


def _loads_list(value: str) -> list[str]:
    if not value:
        return []
    try:
        data = json.loads(value)
        return data if isinstance(data, list) else []
    except json.JSONDecodeError:
        return []


def _to_record_out(record: ActivityRecord) -> ActivityRecordOut:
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
