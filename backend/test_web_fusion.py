"""Run in a fresh process with python test_web_fusion.py. Uses only a temporary SQLite database."""
import os
import sqlite3
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch, MagicMock


def run(path):
    os.environ.update(DATABASE_URL="sqlite:///" + path.as_posix(), OPENAI_API_KEY="", OPENAI_MODEL="")
    old = sqlite3.connect(path)
    old.execute("""CREATE TABLE activity_records (id INTEGER PRIMARY KEY, activity_title TEXT,
        activity_tags TEXT, activity_steps TEXT, activity_question TEXT, record_prompt TEXT,
        mood TEXT, one_line_note TEXT, ai_memory TEXT, created_at DATETIME)""")
    old.execute("INSERT INTO activity_records(id,activity_title) VALUES(1,'legacy')")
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
    card = api.post("/api/activity/recommend", json={}).json()
    assert api.post("/api/activity/recommend", json={"seen_keys": [card["key"]]}).json()["key"] != card["key"]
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
                              response({"verdict":"reject"}), response(dict(draft, minutes=15))]
        assert api.post(creative, headers=a, json={}).is_success
        assert api.post(creative, headers=a, json={}).status_code == 502
        assert api.post(creative, headers=a, json={}).status_code == 502
    assert api.post("/api/auth/logout", headers=a).is_success
    assert api.get(url, headers=a).status_code == 401
    engine.dispose()
    with sqlite3.connect(path) as db:
        assert db.execute("SELECT user_id FROM activity_records WHERE id=1").fetchone() == (None,)
    db.close()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder:
        run(Path(folder) / "test.db")
    print("web fusion checks passed")
