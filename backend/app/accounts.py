from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .auth import hash_password, new_salt, new_session_token, normalize_phone, normalize_username, verify_password
from .database import get_db
from .models import User
from .schemas import AuthResponse, RegisterRequest, LoginRequest, UserOut

router = APIRouter()
DbSession = Annotated[Session, Depends(get_db)]


def _to_user_out(user: User) -> UserOut:
    return UserOut(
        id=user.id,
        nickname=user.nickname,
        username=user.username,
        phone_number=user.phone_number,
        created_at=user.created_at,
    )


def _build_auth_response(user: User) -> AuthResponse:
    if not user.session_token:
        raise HTTPException(status_code=500, detail="User session token is missing.")
    return AuthResponse(token=user.session_token, user=_to_user_out(user))


def _resolve_token(authorization: str | None) -> str:
    if not authorization:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing authorization header.")

    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid authorization header.")
    return token.strip()


def get_current_user(
    authorization: Annotated[str | None, Header()] = None,
    db: Session = Depends(get_db),
) -> User:
    token = _resolve_token(authorization)
    user = db.scalar(select(User).where(User.session_token == token))
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired. Please log in again.")
    return user

@router.post("/api/auth/register", response_model=AuthResponse)
def register(payload: RegisterRequest, db: DbSession) -> AuthResponse:
    username = normalize_username(payload.username)
    if len(username) < 3:
        raise HTTPException(422, "用户名至少三个字符")
    phone_number = normalize_phone(payload.phone_number)
    if not phone_number.isdigit() or len(phone_number) < 6:
        raise HTTPException(422, "请填写有效手机号")
    existing = db.scalar(select(User).where(User.phone_number == phone_number))
    if existing is not None:
        raise HTTPException(status_code=409, detail="该手机号已注册。")

    salt = new_salt()
    user = User(
        browser_id=f"acct:{phone_number}",
        nickname=(payload.nickname or username).strip() or username,
        username=username,
        phone_number=phone_number,
        password_salt=salt,
        password_hash=hash_password(payload.password, salt),
        session_token=new_session_token(),
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "该手机号已注册。")
    db.refresh(user)

    result = _build_auth_response(user)
    return result


@router.post("/api/auth/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: DbSession) -> AuthResponse:
    phone_number = normalize_phone(payload.phone_number)
    user = db.scalar(select(User).where(User.phone_number == phone_number))
    if user is None or not user.password_salt or not user.password_hash:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="手机号或密码错误。")

    if not verify_password(payload.password, user.password_salt, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="手机号或密码错误。")

    user.session_token = new_session_token()
    db.add(user)
    db.commit()
    db.refresh(user)

    result = _build_auth_response(user)
    return result


@router.get("/api/auth/me", response_model=UserOut)
def me(current_user: Annotated[User, Depends(get_current_user)]) -> UserOut:
    result = _to_user_out(current_user)
    return result



CurrentUser = Annotated[User, Depends(get_current_user)]


@router.post("/api/auth/logout", status_code=200)
def logout(user: CurrentUser, db: DbSession) -> None:
    user.session_token = None
    db.commit()
