"""Run in a fresh process with python test_web_fusion.py. Uses only a temporary SQLite database."""
import os
import sqlite3
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch, MagicMock


def check_guest(api, member, card):
    from datetime import datetime
    from app.guest import BEIJING

    draw, ai = "/api/activity/recommend", "/api/activity/creative"
    def quota():
        return api.get("/api/activity/quota").json()

    assert api.post("/api/records", json={"activity": card}).status_code == 401
    assert api.post("/api/notes/help-write", json=dict(
        activity_title="test", record_prompt="test", one_line_note="test")).status_code == 401
    assert api.post(draw, headers={"Authorization": "Bearer invalid"}, json={}).status_code == 401
    assert api.post(ai, json={}).status_code == 503
    with patch("app.main.creative_activity", side_effect=ValueError):
        assert api.post(ai, json={}).status_code == 502
    assert quota() == dict(daily=8, monthly=98)
    with patch("app.main.creative_activity", return_value=card):
        assert api.post(ai, json={}).is_success
    for _ in range(6):
        assert api.post(draw, json={}).is_success
    with ThreadPoolExecutor(4) as pool:
        statuses = list(pool.map(lambda _: api.post(draw, json={}).status_code, range(4)))
    assert sorted(statuses) == [200, 429, 429, 429]
    assert api.post(ai, json={}, headers={"X-Forwarded-For": "192.0.2.1"}).status_code == 429
    assert api.post(draw, json={}, headers=member).is_success
    assert quota() == dict(daily=0, monthly=90)
    with patch("app.guest.network_key", return_value="another"):
        assert quota() == dict(daily=10, monthly=100)

    with patch("app.guest.now") as clock:
        for day in range(2, 11):
            clock.return_value = datetime(2035, 1, day, tzinfo=BEIJING)
            for _ in range(10):
                assert api.post(draw, json={}).is_success
        clock.return_value = datetime(2035, 1, 11, tzinfo=BEIJING)
        assert quota() == dict(daily=10, monthly=0)
        assert api.post(draw, json={}).status_code == 429
        clock.return_value = datetime(2035, 2, 1, tzinfo=BEIJING)
        assert quota() == dict(daily=10, monthly=100)
        assert api.post(draw, json={}).is_success


def run(path):
    os.environ.update(DATABASE_URL="sqlite:///" + path.as_posix(), OPENAI_API_KEY="", OPENAI_MODEL="")
    old = sqlite3.connect(path)
    old.execute("""CREATE TABLE activity_records (id INTEGER PRIMARY KEY, activity_title TEXT,
        activity_tags TEXT, activity_steps TEXT, activity_question TEXT, record_prompt TEXT,
        mood TEXT, one_line_note TEXT, ai_memory TEXT, created_at DATETIME)""")
    old.execute("INSERT INTO activity_records(id,activity_title) VALUES(1,'legacy')")
    old.execute("""INSERT INTO activity_records VALUES
        (2,'legacy complete','[]','[]','?','?','happy','note','memory',CURRENT_TIMESTAMP)""")
    old.commit()
    old.close()

    from fastapi.testclient import TestClient
    from app.main import app
    from app.database import engine, initialize_database
    from app import ai_service
    initialize_database()
    api = TestClient(app)
    assert api.get("/health").is_success
    assert api.get("/api/records").status_code == 401

    def account(phone):
        body = dict(username="tester", phone_number=phone, password="testing123")
        assert api.post("/api/auth/register", json=body).is_success
        assert api.post("/api/auth/register", json=body).status_code == 409
        token = api.post("/api/auth/login", json=body).json()["token"]
        return {"Authorization": "Bearer " + token}

    a, b = account("000001"), account("000002")
    url = "/api/records"
    assert api.get(url, headers=a).json() == []
    payload = dict(request_id="same", title="test", memory="test")
    def save(headers):
        return api.post(url + "/manual", json=payload, headers=headers).json()["id"]
    with ThreadPoolExecutor(4) as pool:
        ids = list(pool.map(save, [a, a, a, b]))
    assert len(set(ids[:3])) == 1 and ids[3] != ids[0]
    target = url + "/" + str(ids[0])
    assert api.patch(target + "/memory", headers=b, json={"ai_memory": "other"}).status_code == 404
    assert api.delete(target, headers=b).status_code == 204
    assert api.patch(target + "/memory", headers=a, json={"ai_memory": "edited"}).is_success
    assert api.get(url, headers=a).json()[0]["ai_memory"] == "edited"
    assert api.delete(target, headers=a).status_code == 204
    assert api.get(url, headers=a).json() == []
    from datetime import datetime
    from app.guest import BEIJING
    with patch("app.guest.now", return_value=datetime(2035, 1, 1, tzinfo=BEIJING)):
        card = api.post("/api/activity/recommend", json={}).json()
        assert api.post("/api/activity/recommend", json={"seen_keys": [card["key"]]}).json()["key"] != card["key"]
        check_guest(api, a, card)
    note = api.post(url, headers=a, json={"activity": card, "request_id": "next"}).json()
    assert note["one_line_note"] == "" and note["ai_memory"]
    creative = "/api/activity/creative"
    assert api.post(creative, headers=a, json={}).status_code == 503
    mock = MagicMock()
    create = mock.with_options.return_value.chat.completions.create
    import json
    def response(data):
        value = MagicMock()
        value.choices[0].message.content = json.dumps(data)
        return value
    draft = dict(title="test activity", intro="test", steps=["a","b","c"], question="?",
                 record_prompt="?", sprite_tip="tip", example="example", minutes=5,
                 location=card["tags"][1], materials=card["tags"][2])
    with patch.object(ai_service, "_get_client", return_value=mock), patch.dict(os.environ, OPENAI_MODEL="test"):
        create.side_effect = [response(draft), response({"verdict":"pass"}), response(draft),
                              response({"verdict":"reject"}), response(dict(draft, minutes=15)),
                              response(draft), response(ai_service.Review.model_json_schema())]
        assert api.post(creative, headers=a, json={}).is_success
        assert api.post(creative, headers=a, json={}).status_code == 502
        assert api.post(creative, headers=a, json={}).status_code == 502
        assert api.post(creative, headers=a, json={}).status_code == 502
    assert api.post("/api/auth/logout", headers=a).is_success
    assert api.get(url, headers=a).status_code == 401
    from app.maintenance import assign, report
    from app.database import SessionLocal
    from app.models import RecordSubmission
    owner = api.get("/api/auth/me", headers=b).json()["id"]
    with SessionLocal.begin() as db:
        assert report(db)["unassigned"] == 2
        db.add(RecordSubmission(request_id="legacy", record_id=2))
        assert not assign(db, owner, [2])["applied"]
        for user_id, batch in [(owner, [2, ids[3]]), (owner, [2, 2]), (-1, [2]), (owner, [2, 1])]:
            try:
                assign(db, user_id, batch, True)
            except ValueError:
                continue
            raise AssertionError("invalid assignment")
        assert report(db)["unassigned"] == 2
    assert ai_service.check_ai() == "unconfigured"
    with patch.object(ai_service, "_get_client", return_value=mock), patch.dict(
        os.environ, OPENAI_API_KEY="test", OPENAI_MODEL="test"
    ):
        create.reset_mock(side_effect=True)
        assert ai_service.check_ai() == "configured" and not create.called
        assert ai_service.check_ai(True) == "reachable"
        create.side_effect = ValueError()
        assert ai_service.check_ai(True) == "unavailable"
    engine.dispose()
    with sqlite3.connect(path) as db:
        assert db.execute("SELECT user_id FROM activity_records WHERE id=1").fetchone() == (None,)
    db.close()
    with SessionLocal.begin() as db:
        assign(db, owner, [2], True)
    assert any(item["id"] == 2 for item in api.get(url, headers=b).json())
    assert api.delete(url + "/2", headers=b).status_code == 204
    with SessionLocal.begin() as db:
        assert db.get(RecordSubmission, "legacy") is None
    engine.dispose()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder:
        run(Path(folder) / "test.db")
    print("web fusion checks passed")
