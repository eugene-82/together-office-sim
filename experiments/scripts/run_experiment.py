"""Track A experiment runner (app-side stand-in).

Runs one headless tool command against the sandbox without user interaction,
captures stdout/stderr/exit code, and records file changes in the sandbox.

usage: python run_experiment.py <label> <timeout_sec> <prompt_file> -- <command...>
Any argument equal to {PROMPT} is replaced with the UTF-8 contents of prompt_file, so
non-ASCII prompts reach the tool intact (shell argv re-encoding mangled Korean text).
"""
import datetime
import hashlib
import json
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SANDBOX = ROOT / "sandbox"
LOGS = ROOT / "logs"


def snapshot():
    files = {}
    for p in sorted(SANDBOX.rglob("*")):
        if p.is_file() and ".git" not in p.parts:
            files[p.relative_to(SANDBOX).as_posix()] = hashlib.sha256(p.read_bytes()).hexdigest()[:16]
    return files


def main():
    label, timeout, prompt_file = sys.argv[1], int(sys.argv[2]), sys.argv[3]
    prompt = pathlib.Path(prompt_file).read_text(encoding="utf-8").strip()
    cmd = [prompt if a == "{PROMPT}" else a for a in sys.argv[sys.argv.index("--") + 1:]]
    LOGS.mkdir(exist_ok=True)

    before = snapshot()
    notes_before = (SANDBOX / "notes.txt").read_text(encoding="utf-8")
    started = datetime.datetime.now().astimezone()
    try:
        proc = subprocess.run(cmd, cwd=SANDBOX, stdin=subprocess.DEVNULL, capture_output=True,
                              timeout=timeout)
        exit_code, out, err = proc.returncode, proc.stdout, proc.stderr
    except subprocess.TimeoutExpired as e:
        exit_code, out, err = "timeout", e.stdout or b"", e.stderr or b""
    ended = datetime.datetime.now().astimezone()
    after = snapshot()
    notes_after = (SANDBOX / "notes.txt").read_text(encoding="utf-8")

    (LOGS / f"{label}.stdout.txt").write_bytes(out)
    (LOGS / f"{label}.stderr.txt").write_bytes(err)
    changed = {k: (before.get(k), after.get(k)) for k in set(before) | set(after) if before.get(k) != after.get(k)}
    git_status = subprocess.run(["git", "status", "--porcelain"], cwd=SANDBOX, capture_output=True,
                                text=True).stdout
    summary = {
        "label": label,
        "command": cmd,
        "cwd": str(SANDBOX),
        "started": started.isoformat(timespec="seconds"),
        "ended": ended.isoformat(timespec="seconds"),
        "duration_sec": round((ended - started).total_seconds(), 1),
        "exit_code": exit_code,
        "stdout_bytes": len(out),
        "stderr_bytes": len(err),
        "changed_files": changed,
        "notes_added_text": notes_after[len(notes_before):] if notes_after.startswith(notes_before) else None,
        "notes_after": notes_after,
        "git_status": git_status,
    }
    (LOGS / f"{label}.summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2),
                                                encoding="utf-8")
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
