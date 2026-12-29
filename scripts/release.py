"""Server half of publish.py, invoked under the project deployment lock."""
import ctypes
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
import zipfile

BASE = Path("/aiModels/wanwu-sprites")
WEB = Path("/opt/1panel/apps/openresty/openresty/www/wanwu-sprites")
APP = BASE / "app"
BACKUP = BASE / "scripts/backup.py"
VERSION = BASE / ".published"
SERVICE = "wanwu-sprites.service"


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def manifest(root, source=False):
    result = {}
    for file in root.rglob("*"):
        name = file.relative_to(root).as_posix()
        require(not file.is_symlink(), f"意外链接 {file}")
        if file.is_dir() or (source and name.startswith("frontend/dist/")):
            continue
        data = file.read_bytes()
        if source and b"\x00" not in data:
            data = data.replace(b"\r\n", b"\n")
        result[name] = hashlib.sha256(data).hexdigest()
    return result


def exchange(a, b):
    # Both paths are on the same volume. Keep the previous entry for rollback.
    rename = ctypes.CDLL(None, use_errno=True).renameat2
    if rename(-100, os.fsencode(a), -100, os.fsencode(b), 2):
        raise OSError(ctypes.get_errno(), f"交换失败 {a} {b}")


def move(a, b):
    if a.exists() and b.exists():
        exchange(a, b)
    elif a.exists():
        a.rename(b)
    else:
        b.rename(a)


def check_site():
    client = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    for attempt in range(15):
        try:
            for port in (18273, 8273):
                with client.open(f"http://127.0.0.1:{port}/health", timeout=3) as r:
                    require(json.load(r).get("database") == "ok", "数据库检查失败")
            with client.open("http://127.0.0.1:8273/", timeout=3) as r:
                require(r.read() == (WEB / "index.html").read_bytes(), "站点入口不匹配")
            return
        except (OSError, RuntimeError, ValueError):
            if attempt == 14:
                raise
            time.sleep(1)


def restart():
    subprocess.run(["systemctl", "restart", SERVICE], check=True)


def activate(pairs, backend, verify):
    done = []
    try:
        for live, staged in pairs:
            move(live, staged)
            done.append((live, staged))
        if backend:
            restart()
        verify()
    except BaseException:
        for live, staged in reversed(done):
            move(live, staged)
        if backend and done:
            restart()
        check_site()
        print("已恢复原版本并通过健康检查", flush=True)
        raise


def release(stage, previous, hashes, target, work, static):
    require(Path.cwd() == BASE, "部署目录错误")
    require(not VERSION.exists() or VERSION.read_text().strip() == previous, "已有其他发布")
    require(all(p.is_dir() and not p.is_symlink() for p in (WEB, APP)), "站点目录异常")
    require(not BACKUP.is_symlink(), "备份路径异常")
    for name, digest in zip(("previous", "app", "web"), hashes, strict=True):
        bundle = stage / (name + ".zip")
        require(hashlib.sha256(bundle.read_bytes()).hexdigest() == digest, "传输校验失败")
        with zipfile.ZipFile(bundle) as z:
            z.extractall(work / name)
    new = work / "app"
    expected = manifest(work / "previous", True)
    live = manifest(APP, True)
    # The first manual install kept the timer script outside the git tree.
    if not VERSION.exists() and "scripts/backup.py" not in live:
        live["scripts/backup.py"] = expected["scripts/backup.py"]
    require(live == expected, "线上源码有未同步修改，停止发布")
    require(BACKUP.read_bytes() == (work / "previous/scripts/backup.py").read_bytes(), "定时脚本已变更")
    current_web = manifest(WEB)
    require(current_web == manifest(APP / "frontend/dist"), "线上静态目录有额外改动")
    wanted = manifest(new, True)
    changed = {key for key in wanted.keys() | live.keys() if wanted.get(key) != live.get(key)}
    require(not changed.intersection({"backend/app/models.py", "backend/app/database.py",
                                      "backend/requirements.txt"}), "模型、数据库或依赖变化需人工检查迁移")
    backend = any(key.startswith("backend/") for key in changed)
    web = manifest(work / "web")
    require("index.html" in web and any(k.endswith(".js") for k in web), "构建产物不完整")
    shutil.copytree(work / "web", new / "frontend/dist")
    # Only the isolated test copy is accessible to the service account.
    with tempfile.TemporaryDirectory(dir=BASE, prefix=".verify-") as folder:
        test = Path(folder)
        shutil.copytree(new / "backend", test / "backend")
        test.chmod(0o755)
        subprocess.run(["runuser", "-u", "wanwu", "--", str(BASE / "venv/bin/python"),
                        "-B", "test_web_fusion.py"], cwd=test / "backend", check=True)
    check_site()
    print(f"源码变化 {len(changed)}，后端重启 {backend}，静态切换 {web != current_web}", flush=True)
    if target == "check":
        return
    if previous == target and VERSION.exists() and current_web == web:
        print("已是目标版本")
        return
    subprocess.run(["systemctl", "start", "wanwu-backup.service"], check=True)
    pairs = []
    # Leave unchanged directories in place, especially the API working directory.
    for name in sorted({p.name for p in APP.iterdir()} | {p.name for p in new.iterdir()}):
        if name == "backend" and not backend:
            continue
        a, b = APP / name, new / name
        if a.is_dir() and b.is_dir() and manifest(a) == manifest(b):
            continue
        if a.is_file() and b.is_file() and a.read_bytes() == b.read_bytes():
            continue
        pairs.append((a, b))
    if "scripts/backup.py" in changed:
        pairs.append((BACKUP, Path(shutil.copyfile(new / "scripts/backup.py", work / "backup.py"))))
    if web != current_web:
        shutil.copytree(work / "web", static / "site")
        pairs.append((WEB, static / "site"))
    marker = work / "version"
    marker.write_text(target + "\n")

    def verify():
        require(manifest(APP, True) == wanted and manifest(WEB) == web, "发布文件不一致")
        require(BACKUP.read_bytes() == (APP / "scripts/backup.py").read_bytes(), "备份脚本不一致")
        check_site()
        marker.replace(VERSION)

    activate(pairs, backend, verify)
    print("服务器版本", target)


if __name__ == "__main__":
    os.umask(0o022)
    with tempfile.TemporaryDirectory(dir=BASE, prefix=".stage-") as work, \
         tempfile.TemporaryDirectory(dir=WEB.parent, prefix=".wanwu-") as static:
        release(Path(sys.argv[1]), sys.argv[2], sys.argv[3:6], sys.argv[6], Path(work), Path(static))
