"""在项目根目录运行 python tools/publish.py。仅发布已跟踪或已暂存的代码。"""
import hashlib
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
TOOLS = ROOT / ".tools"
SSH = [
    "C:/Program Files/Git/usr/bin/ssh.exe", "-T", "-o", "BatchMode=yes",
    "-o", "IdentitiesOnly=yes", "-o", "StrictHostKeyChecking=yes",
    "-o", "UserKnownHostsFile=.tools/tarot-host", "-i", ".tools/tarot-release",
    "root@39.106.174.56",
]
REPO = "https://github.com/nanakooo/tarot-ai.git"
SECRET = re.compile(
    rb"-----BEGIN [A-Z ]*PRIVATE KEY-----|gh[pousr]_[a-zA-Z0-9]{36,}|"
    rb"github_pat_[a-zA-Z0-9_]{30,}|sk-[a-zA-Z0-9_-]{24,}|AKIA[A-Z0-9]{16}|"
    rb"(?i:api[_-]?key|password|secret|token)\s*[:=]\s*['\"][^'\"]{12,}['\"]"
)


def run(*args, **options):
    subprocess.run(args, check=True, **options)


def git(*args):
    return subprocess.check_output(["git", *args]).decode().strip()


def check_files():
    run("git", "diff", "--cached", "--check")
    run("git", "fetch", "origin", "main")
    run("git", "merge-base", "--is-ancestor", "origin/main", "HEAD")
    for name in git("ls-files", "--cached").splitlines():
        path = Path(name)
        if path.name == ".env" or path.suffix in {".pem", ".key", ".p12", ".log"}:
            sys.exit(f"禁止发布敏感文件 {name}")
    for name in git("diff", "--cached", "origin/main", "--name-only", "--diff-filter=ACMR").splitlines():
        if SECRET.search(subprocess.check_output(["git", "show", ":" + name])):
            sys.exit(f"疑似密钥，请检查 {name}")


def main():
    os.chdir(ROOT)
    if git("branch", "--show-current") != "main" or git("remote", "get-url", "--push", "origin") != REPO:
        sys.exit("请检查 main 分支及 GitHub 地址")
    if git("ls-files", "--others", "--exclude-standard"):
        sys.exit("请先用 git add 选定新增文件，或将本地文件加入忽略列表")
    run(*SSH, "check")
    run("git", "add", "-u")
    check_files()
    python = TOOLS / "release-env/Scripts/python.exe"
    if not python.exists():
        run(sys.executable, "-m", "venv", str(python.parents[1]))
    run(str(python), "-m", "pip", "install", "-r", "agent/requirements.txt")
    if not (TOOLS / "release-audit/pip_audit").exists():
        run(sys.executable, "-m", "pip", "install", "--target", str(TOOLS / "release-audit"), "pip-audit")
    run(sys.executable, "-X", "utf8", "-m", "pip_audit", "-r", "agent/requirements.txt",
        "--progress-spinner", "off", env={**os.environ, "PYTHONPATH": str(TOOLS / "release-audit")})
    run("npm.cmd", "ci", "--prefix", "frontend")
    run("npm.cmd", "audit", "--prefix", "frontend", "--audit-level=high")
    run("npm.cmd", "test", "--prefix", "frontend")
    run("npm.cmd", "run", "build", "--prefix", "frontend")
    run(str(python), "-m", "unittest", "discover", "-s", "agent/tests")
    run(str(python), "tools/build_kb_supplement.py", "--check")
    if git("diff", "--name-only"):
        sys.exit("检查期间文件发生变化，请重新发布")
    if git("diff", "--cached", "--name-only"):
        run("git", "commit", "-m", " ".join(sys.argv[1:]) or "chore: 发布项目更新")
    revision = git("rev-parse", "HEAD")
    with tempfile.TemporaryFile() as package:
        run("git", "archive", "--format=tar.gz", revision, ".dockerignore", "deploy/Dockerfile.lite",
            "agent/app", "agent/requirements.txt", "frontend/src", "frontend/public",
            "frontend/package.json", "frontend/package-lock.json", "frontend/index.html",
            "frontend/vite.config.js", "knowledge/cards_seed.json", "preview_app/main.py",
            "preview_app/data/tarot_kb.db", stdout=package)
        if package.tell() >= 150000000:
            sys.exit("发布包超过服务器限制")
        package.seek(0)
        data = package.read()
    run("git", "push", "origin", revision + ":refs/heads/main")
    digest = hashlib.sha256(data).hexdigest()
    run(*SSH, "publish", input=f"{revision} {digest}\n".encode() + data)


if __name__ == "__main__":
    main()
