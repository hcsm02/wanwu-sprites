from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

load_dotenv()

DEFAULT_DB_PATH = Path(__file__).resolve().parents[2] / "data" / "sqlite" / "wanwu_sprites.db"
legacy = DEFAULT_DB_PATH.parent.parent / DEFAULT_DB_PATH.name
if not os.getenv("DATABASE_URL") and legacy.exists():
    if DEFAULT_DB_PATH.exists():
        raise RuntimeError("发现两份回忆库，请用 DATABASE_URL 指定要使用的数据库")
    DEFAULT_DB_PATH = legacy

DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{DEFAULT_DB_PATH}")

if DATABASE_URL.startswith("sqlite:///") and DATABASE_URL != "sqlite:///:memory:":
    raw_path = DATABASE_URL.removeprefix("sqlite:///")
    candidate_path = Path(raw_path)
    if not candidate_path.is_absolute():
        candidate_path = Path(__file__).resolve().parents[2] / candidate_path
    candidate_path.parent.mkdir(parents=True, exist_ok=True)
    DATABASE_URL = f"sqlite:///{candidate_path.resolve()}"

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(DATABASE_URL, connect_args=connect_args)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def initialize_database():
    from sqlalchemy import inspect, text

    Base.metadata.create_all(bind=engine)
    with engine.begin() as conn:
        columns = inspect(conn).get_columns("activity_records")
        if not any(column["name"] == "user_id" for column in columns):
            conn.execute(text("ALTER TABLE activity_records ADD COLUMN user_id INTEGER"))
            conn.execute(text("CREATE INDEX ix_activity_records_user_id ON activity_records(user_id)"))
