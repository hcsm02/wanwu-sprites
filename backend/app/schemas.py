from __future__ import annotations

from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, Field, ConfigDict


class ActivityContext(BaseModel):
    duration: str = Field(default="5 分钟")
    location: str = Field(default="家里")
    materials: str = Field(default="不用材料")
    child_state: str = Field(default="随便推荐")
    seen_keys: list[str] = Field(default_factory=list, max_length=1000)
    child_age: Optional[int] = Field(default=None, ge=1, le=18)


class ActivityCard(BaseModel):
    example: str = ""
    key: str = ""
    title: str
    tags: List[str]
    intro: str
    steps: List[str]
    question: str
    record_prompt: str
    sprite_tip: str


class CreateRecordRequest(BaseModel):
    request_id: Optional[str] = Field(default=None, min_length=1, max_length=80)
    activity: ActivityCard
    mood: str = Field(default="开心")
    one_line_note: str = Field(default="")


class ActivityRecordOut(BaseModel):
    id: int
    activity_title: str
    activity_tags: List[str]
    activity_steps: List[str]
    activity_question: str
    record_prompt: str
    mood: str
    one_line_note: str
    ai_memory: str
    created_at: datetime

    class Config:
        from_attributes = True


class HelpWriteRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    activity_title: str = Field(min_length=1, max_length=120)
    record_prompt: str = Field(min_length=1, max_length=500)
    one_line_note: str = Field(min_length=1, max_length=80)


class HelpWriteResponse(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    one_line_note: str = Field(min_length=1, max_length=80)


class UpdateMemoryRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    ai_memory: str = Field(min_length=1, max_length=1000)


class CreateManualMemoryRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    request_id: str = Field(min_length=1, max_length=80)
    title: str = Field(min_length=1, max_length=120)
    memory: str = Field(min_length=1, max_length=1000)


class RegisterRequest(BaseModel):
    username: str = Field(min_length=3, max_length=40)
    phone_number: str = Field(min_length=6, max_length=20)
    password: str = Field(min_length=6, max_length=120)
    nickname: Optional[str] = Field(default=None, max_length=80)


class LoginRequest(BaseModel):
    phone_number: str = Field(min_length=6, max_length=20)
    password: str = Field(min_length=6, max_length=120)


class UserOut(BaseModel):
    id: int
    nickname: str
    username: Optional[str] = None
    phone_number: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


class AuthResponse(BaseModel):
    token: str
    user: UserOut
