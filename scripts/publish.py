"""Publish an inspected snapshot of main from the Windows development machine."""
import argparse
import hashlib
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
REMOTE = "root@120.24.168.78"
BASE = "/aiModels/wanwu-sprites"
REPO = "https://github.com/hcsm02/wanwu-sprites.git"
HOST_KEY = "120.24.168.78 ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIPpduXGNLdjDRfo0esAUNcoa2+h+p4he9UnJZnyX0y1I"
INITIAL = "5c00df87fb60e69ba8e6cdc2fc79bf8308c5cf20"


def run(*args, capture=False, **options):
    result = subprocess.run(args, check=True, stdout=subprocess.PIPE if capture else None, **options)
    if capture:
        return result.stdout.decode("utf8").strip()


def git(*args):
    return run("git", *args, capture=True)


def archive(ref, path):
    run("git", "-c", "core.autocrlf=false", "archive", "--format=zip", "-o", path, ref)


def validate(path):
    name = Path(path).name.lower()
    if path == "frontend/.env.production":
        return
    if (path.startswith("data/") and name != ".gitkeep") or re.search(
        r"^\.env|\.db|\.sqlite|\.pem$|\.key$|\.pfx$|\.log$|^id_|credential|secret|password", name
    ) or set(path.split("/")) & {"backups", "database", "config", "logs", "node_modules", ".venv", "dist"}:
        raise ValueError(f"请排除可能含数据或凭证的文件 {path}")


def prepare(tmp, args):
    if git("branch", "--show-current") != "main" or any(
        git("remote", "get-url", *flags, "origin") != REPO for flags in [(), ("--push",)]
    ):
        raise ValueError("请在玩悟精灵原仓库 main 上运行")
    run("git", "fetch", "origin", "main")
    run("git", "merge-base", "--is-ancestor", "FETCH_HEAD", "HEAD")
    if git("diff", "--cached", "--name-only") or git("ls-files", "-u"):
        raise ValueError("请先处理暂存区中的改动或冲突")
    head = git("rev-parse", "HEAD")
    for marker in ("MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-merge", "rebase-apply"):
        if Path(git("rev-parse", "--git-path", marker)).exists():
            raise ValueError("请先完成进行中的 Git 操作")
    idx = dict(os.environ, GIT_INDEX_FILE=str(tmp / "index"))
    run("git", "read-tree", head, env=idx)
    run("git", "add", "-A", env=idx)
    tree = run("git", "write-tree", env=idx, capture=True)
    for entry in git("ls-tree", "-rz", tree).split("\0"):
        if entry:
            meta, name = entry.split("\t", 1)
            if not meta.startswith("100"):
                raise ValueError(f"不支持链接或子模块 {name}")
            validate(name)
    run("git", "diff", "--check", head, tree)
    run("git", "diff", "--stat", "--stat-width=100", "FETCH_HEAD", tree)
    archive(tree, tmp / "app.zip")
    with zipfile.ZipFile(tmp / "app.zip") as z:
        z.extractall(tmp / "app")
    app = tmp / "app"
    if (app / "frontend/.env.production").read_text().strip() != "VITE_API_BASE_URL=.":
        raise ValueError("生产配置仅允许同源 API 地址")
    if not args.check and not args.yes:
        if input("请核对以上文件。输入 Y 确认提交、推送 main 并发布到 8273：").strip().lower() != "y":
            raise ValueError("已取消")
    # The backend suite runs on the staged source under the service account before push.
    run("npm.cmd", "ci", "--no-audit", "--no-fund", cwd=app / "frontend")
    run("npm.cmd", "run", "build", cwd=app / "frontend")
    dist = app / "frontend/dist"
    with zipfile.ZipFile(tmp / "web.zip", "w", zipfile.ZIP_DEFLATED) as z:
        for file in dist.rglob("*"):
            if file.is_file():
                z.write(file, file.relative_to(dist))
    return head, tree


def publish(tmp, args):
    head, tree = prepare(tmp, args)
    host = tmp / "known_hosts"
    host.write_text(HOST_KEY + "\n", encoding="ascii")
    opts = ["-F", "none", "-o", "BatchMode=yes", "-o", "IdentitiesOnly=yes",
            "-o", "StrictHostKeyChecking=yes", "-o", f"UserKnownHostsFile={host}",
            "-o", "GlobalKnownHostsFile=none", "-o", "ConnectTimeout=10",
            "-i", str(Path.home() / ".ssh/wanwu_sprites_120_24_168_78_ed25519")]

    def ssh(command, **kw):
        return run("ssh", *opts, REMOTE, "cd " + BASE + " && " + command, **kw)

    previous = ssh("if test -f .published; then cat .published; else echo " + INITIAL + "; fi", capture=True)
    if not re.fullmatch("[0-9a-f]{40}", previous):
        raise ValueError("无法识别线上版本")
    run("git", "merge-base", "--is-ancestor", previous, head)
    archive(previous, tmp / "previous.zip")
    stage = ssh("mktemp -d ./publish.XXXXXXXX", capture=True)
    if not re.fullmatch(r"\./publish\.[a-zA-Z0-9]{8}", stage):
        raise ValueError("远端暂存路径异常")
    try:
        bundles = [tmp / name for name in ("previous.zip", "app.zip", "web.zip")]
        run("scp", *opts, *bundles, f"{REMOTE}:{BASE}/{stage}/")
        sums = [hashlib.sha256(p.read_bytes()).hexdigest() for p in bundles]
        command = f"flock -n .publish.lock /usr/bin/python3.11 - {stage} {previous} " + " ".join(sums)
        script = (tmp / "app/scripts/release.py").read_bytes().replace(b"\r\n", b"\n")
        ssh(command + " check", input=script)
        if args.check:
            print("预演通过，未提交、推送或切换服务")
            return
        idx = dict(os.environ, GIT_INDEX_FILE=str(tmp / "index"))
        run("git", "add", "-A", env=idx)
        if (git("branch", "--show-current") != "main" or git("rev-parse", "HEAD") != head
                or git("write-tree") != git("rev-parse", "HEAD^{tree}")
                or run("git", "write-tree", env=idx, capture=True) != tree):
            raise ValueError("分支、暂存区或工作区已变化，请重新运行")
        if git("rev-parse", "HEAD^{tree}") != tree:
            run("git", "add", "-A")
            if git("write-tree") != tree:
                raise ValueError("工作区已变化，停止发布，请检查暂存区")
            run("git", "commit", "-m", args.message or "发布玩悟精灵更新 " + tree[:10])
        commit = git("rev-parse", "HEAD")
        if git("rev-parse", "HEAD^{tree}") != tree or git("branch", "--show-current") != "main":
            raise ValueError("提交与已验证版本不一致")
        run("git", "push", "origin", commit + ":refs/heads/main")
        if git("ls-remote", "origin", "refs/heads/main").split()[0] != commit:
            raise ValueError("GitHub main 已变化")
        print("GitHub 已同步", commit, flush=True)
        ssh(command + " " + commit, input=script)
        run("curl.exe", "--noproxy", "*", "-fsS", "--max-time", "10", "http://120.24.168.78:8273/health")
        print("\n发布完成 http://120.24.168.78:8273/", commit)
    finally:
        ssh(f"rm -f {stage}/previous.zip {stage}/app.zip {stage}/web.zip && rmdir {stage}")


if __name__ == "__main__":
    os.chdir(ROOT)
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--yes", action="store_true")
    parser.add_argument("-m", "--message")
    parent = Path("D:/Temp/wanwu-sprites")
    parent.mkdir(parents=True, exist_ok=True)
    try:
        with tempfile.TemporaryDirectory(prefix="publish-", dir=parent) as temp:
            os.environ.update(TEMP=temp, TMP=temp, TMPDIR=temp, PYTHONDONTWRITEBYTECODE="1",
                              npm_config_cache=str(Path(temp) / "npm"))
            os.environ.pop("VITE_API_BASE_URL", None)
            publish(Path(temp), parser.parse_args())
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        sys.exit(f"发布未完成，请检查上方输出。{error}")
