"""Shared guest quota. SQLite serializes reservations before checking totals."""
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from ipaddress import ip_address
from uuid import uuid4

from fastapi import HTTPException, Request
from sqlalchemy import Column, Integer, String, case, delete, func, select, update

from .accounts import get_current_user
from .database import Base, SessionLocal

BEIJING = timezone(timedelta(hours=8))
DAILY, MONTHLY = 10, 100


class GuestDraw(Base):
    __tablename__ = "guest_draws"
    id = Column(String, primary_key=True)
    network = Column(String, index=True, nullable=False)
    day = Column(String, index=True, nullable=False)
    expires = Column(Integer, index=True)


def now():
    return datetime.now(BEIJING)


def network_key(request: Request):
    # Uvicorn resolves the trusted proxy. Never parse client-supplied headers here.
    if not request.client:
        raise HTTPException(503, "无法识别网络，请稍后重试。")
    host = request.client.host
    try:
        addr = ip_address(host)
        host = str(getattr(addr, "ipv4_mapped", None) or addr)
    except ValueError:
        pass  # In-process clients may use a host name.
    return sha256(host.encode()).hexdigest()


def remaining(db, network, instant):
    day = instant.date().isoformat()
    today, month = db.execute(select(
        func.count(case((GuestDraw.day == day, 1))), func.count()
    ).where(
        GuestDraw.network == network, GuestDraw.day >= day[:7] + "-01",
        GuestDraw.expires.is_(None) | (GuestDraw.expires > instant.timestamp()),
    )).one()
    return {"daily": DAILY - today, "monthly": MONTHLY - month}


def guest_quota(request: Request):
    with SessionLocal() as db:
        return remaining(db, network_key(request), now())


@contextmanager
def draw_slot(request: Request, db):
    if "authorization" in request.headers:
        get_current_user(request.headers["authorization"], db)
        yield
        return

    network = network_key(request)
    key = uuid4().hex
    with SessionLocal.begin() as tx:
        instant = now()
        day = instant.date().isoformat()
        tx.execute(delete(GuestDraw).where(
            (GuestDraw.day < day[:7] + "-01") | (GuestDraw.expires <= instant.timestamp())
        ))
        quota = remaining(tx, network, instant)
        if quota["monthly"] <= 0:
            raise HTTPException(429, "本网络本月游客次数已用完，请登录或下月再试。")
        if quota["daily"] <= 0:
            raise HTTPException(429, "本网络今日游客次数已用完，请登录或明天再试。")
        # Release the write lock during generation. Abandoned requests expire.
        tx.add(GuestDraw(id=key, network=network, day=day, expires=int(instant.timestamp()) + 600))
    try:
        yield
    except Exception:
        with SessionLocal.begin() as tx:
            tx.execute(delete(GuestDraw).where(GuestDraw.id == key))
        raise
    else:
        with SessionLocal.begin() as tx:
            tx.execute(update(GuestDraw).where(GuestDraw.id == key).values(expires=None))
