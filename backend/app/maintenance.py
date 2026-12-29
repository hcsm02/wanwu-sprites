"""Run from backend with python -m app.maintenance. Requires database access."""
import argparse
import json
from pathlib import Path

from sqlalchemy import func, select, update
from sqlalchemy.exc import SQLAlchemyError

from .ai_service import check_ai
from .database import SessionLocal, engine
from .record_output import to_record_out
from .models import ActivityRecord, User


def report(db):
    unowned = ActivityRecord.user_id.is_(None)
    return {
        "database": db.get_bind().dialect.name,
        "users": db.scalar(select(func.count(User.id))),
        "records": db.scalar(select(func.count(ActivityRecord.id))),
        "unassigned": db.scalar(select(func.count(ActivityRecord.id)).where(unowned)),
    }


def assign(db, user_id, ids, apply=False):
    if not ids or len(set(ids)) != len(ids):
        raise ValueError("请指定不重复的记录编号")
    user = db.get(User, user_id)
    if not user or not user.password_hash or not user.phone_number:
        raise ValueError("目标必须是已注册账号")
    eligible = (ActivityRecord.id.in_(ids), ActivityRecord.user_id.is_(None))
    if db.scalar(select(func.count(ActivityRecord.id)).where(*eligible)) != len(ids):
        raise ValueError("记录不存在或已有归属，未执行迁移")
    for record in db.scalars(select(ActivityRecord).where(*eligible)):
        if record.created_at is None:
            raise ValueError(f"记录 {record.id} 缺少创建时间")
        try:
            to_record_out(record)
        except ValueError:
            raise ValueError(f"记录 {record.id} 无法在回忆列表中显示") from None
    if apply:
        result = db.execute(update(ActivityRecord).where(*eligible).values(user_id=user_id))
        if result.rowcount != len(ids):
            raise ValueError("归属已变化，取消整批迁移")
    return {"user_id": user_id, "phone_suffix": user.phone_number[-4:],
            "records": ids, "applied": apply}


def main():
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest="command", required=True)
    status = commands.add_parser("status")
    status.add_argument("--check-ai", action="store_true")
    commands.add_parser("unassigned")
    move = commands.add_parser("assign")
    move.add_argument("--user", type=int, required=True)
    move.add_argument("--records", nargs="+", type=int, required=True)
    move.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    if engine.dialect.name == "sqlite" and not Path(engine.url.database or "").is_file():
        parser.error("数据库文件不存在，请核对 DATABASE_URL")
    try:
        with SessionLocal.begin() as db:
            if args.command == "assign":
                result = assign(db, args.user, args.records, args.apply)
            elif args.command == "unassigned":
                result = list(db.scalars(select(ActivityRecord.id).where(
                    ActivityRecord.user_id.is_(None)).order_by(ActivityRecord.id)))
            else:
                result = report(db)
    except ValueError as exc:
        parser.error(str(exc))
    except SQLAlchemyError:
        parser.error("数据库操作失败，请核对连接、权限和表结构")
    if args.command == "status":
        result["ai"] = check_ai(args.check_ai)
    print(json.dumps(result, ensure_ascii=False))
    if args.command == "status" and args.check_ai and result["ai"] != "reachable":
        raise SystemExit(1)


if __name__ == "__main__":
    main()
