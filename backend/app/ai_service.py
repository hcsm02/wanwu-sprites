from __future__ import annotations

import json
import os
import random
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from openai import OpenAI

from .schemas import ActivityCard, ActivityContext

load_dotenv()

DATA_PATH = Path(__file__).with_name("data") / "activity_library.json"

ANY_STATE = frozenset(
    {
        "随便推荐",
        "精力旺盛",
        "想安静些",
        "情绪一般",
        "Calm mode",
        "Full energy",
        "Need quiet",
        "Moody",
    }
)


@dataclass(frozen=True)
class ActivityTemplate:
    key: str
    title: str
    intro: str
    steps: tuple[str, str, str]
    question: str
    record_prompt: str
    sprite_tip: str
    durations: frozenset[str]
    locations: frozenset[str]
    materials: frozenset[str]
    child_states: frozenset[str]

    @classmethod
    def from_payload(cls, payload: dict[str, Any], index: int) -> "ActivityTemplate":
        return cls(
            key=_read_string(payload, "key", index),
            title=_read_string(payload, "title", index),
            intro=_read_string(payload, "intro", index),
            steps=_read_steps(payload, index),
            question=_read_string(payload, "question", index),
            record_prompt=_read_string(payload, "record_prompt", index),
            sprite_tip=_read_string(payload, "sprite_tip", index),
            durations=frozenset(_read_string_list(payload, "durations", index)),
            locations=frozenset(_read_string_list(payload, "locations", index)),
            materials=frozenset(_read_string_list(payload, "materials", index)),
            child_states=frozenset(_read_string_list(payload, "child_states", index)),
        )

    def to_card(self, context: ActivityContext) -> ActivityCard:
        return ActivityCard(
            title=self.title,
            tags=[context.duration, context.location, context.materials],
            intro=self.intro,
            steps=list(self.steps),
            question=self.question,
            record_prompt=self.record_prompt,
            sprite_tip=self.sprite_tip,
        )


def _read_string(payload: dict[str, Any], field: str, index: int) -> str:
    value = payload.get(field)
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"Invalid activity field '{field}' at index {index}")
    return value.strip()


def _read_string_list(payload: dict[str, Any], field: str, index: int) -> list[str]:
    value = payload.get(field)
    if not isinstance(value, list) or not value:
        raise ValueError(f"Invalid activity list '{field}' at index {index}")

    items: list[str] = []
    for item in value:
        if not isinstance(item, str) or not item.strip():
            raise ValueError(f"Invalid item in '{field}' at index {index}")
        items.append(item.strip())
    return items


def _read_steps(payload: dict[str, Any], index: int) -> tuple[str, str, str]:
    steps = _read_string_list(payload, "steps", index)
    if len(steps) != 3:
        raise ValueError(f"Activity steps must contain exactly 3 items at index {index}")
    return steps[0], steps[1], steps[2]


def _load_library_payload() -> list[dict[str, Any]]:
    with DATA_PATH.open("r", encoding="utf-8") as file:
        payload = json.load(file)

    if not isinstance(payload, list) or not payload:
        raise ValueError("Activity library must be a non-empty JSON array.")

    validated: list[dict[str, Any]] = []
    for item in payload:
        if not isinstance(item, dict):
            raise ValueError("Each activity library entry must be an object.")
        validated.append(item)
    return validated


@lru_cache(maxsize=1)
def get_activity_library() -> tuple[ActivityTemplate, ...]:
    return tuple(
        ActivityTemplate.from_payload(item, index)
        for index, item in enumerate(_load_library_payload())
    )


def _get_ai_settings() -> tuple[str, str, str]:
    return (
        os.getenv("OPENAI_API_KEY", "").strip(),
        os.getenv("OPENAI_MODEL", "").strip(),
        os.getenv("OPENAI_BASE_URL", "").strip(),
    )


def _get_client() -> OpenAI | None:
    api_key, _, base_url = _get_ai_settings()
    if not api_key:
        return None

    if base_url:
        return OpenAI(api_key=api_key, base_url=base_url)

    return OpenAI(api_key=api_key)


def _score_template(template: ActivityTemplate, context: ActivityContext) -> int:
    score = 0

    if context.duration in template.durations:
        score += 4
    if context.location in template.locations:
        score += 4
    if context.materials in template.materials:
        score += 4
    if context.child_state in template.child_states:
        score += 2

    if context.materials in {"不用材料", "No materials"} and context.materials not in template.materials:
        score -= 3
    if context.location in {"户外", "Outdoors"} and context.location not in template.locations:
        score -= 3
    if context.location in {"路上", "On the go"} and context.location not in template.locations:
        score -= 2

    return score


def _choose_template(context: ActivityContext) -> ActivityTemplate:
    ranked = sorted(
        ((template, _score_template(template, context)) for template in get_activity_library()),
        key=lambda item: item[1],
        reverse=True,
    )

    top_score = ranked[0][1]
    top_candidates = [template for template, score in ranked if score == top_score]
    return random.choice(top_candidates)


def recommend_activity(context: ActivityContext) -> ActivityCard:
    return _choose_template(context).to_card(context)


def create_memory(activity_title: str, mood: str, one_line_note: str) -> str:
    clean_note = one_line_note.strip()
    if not clean_note:
        clean_note = "我们完成了这个小活动。"

    client = _get_client()
    api_key, model, _ = _get_ai_settings()
    if client is None or not api_key or not model:
        return (
            f"今天我们一起完成了《{activity_title}》。孩子的状态是“{mood}”。"
            f"{clean_note} 这是一个简单但值得保存的亲子时刻。"
        )

    prompt = f"""
你是“忆精灵”，负责把家长的一句话记录整理成简短、真实、温和的亲子记忆。
活动：{activity_title}
孩子/家长感受：{mood}
家长的一句话记录：{clean_note}

要求：
- 100-180 字
- 不夸张，不编造具体事实
- 重点保留真实感受、互动瞬间和可回看的记忆感
- 不要写成教育评价报告
"""

    try:
        response = client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": "你是温和、克制、真实的亲子记忆整理助手。"},
                {"role": "user", "content": prompt},
            ],
            temperature=0.6,
        )
        return (response.choices[0].message.content or "").strip()
    except Exception:
        return (
            f"今天我们一起完成了《{activity_title}》。孩子的状态是“{mood}”。"
            f"{clean_note} 这是一个简单但值得保存的亲子时刻。"
        )
