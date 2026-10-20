"""Track A cancel probe: start a headless tool run, kill its process tree after N seconds.

usage: python run_cancel.py <label> <kill_after_sec> <prompt_file> -- <command...>
{PROMPT} in the command is replaced with the UTF-8 contents of prompt_file.
Termination uses Windows `taskkill /T /F` on the tool's process tree (an OS-level stop,
not a tool-provided cancel command).
"""
import datetime
import json
import pathlib
import subprocess
import sys
import time

ROOT = pathlib.Path(__file__).resolve().parent.parent
SANDBOX = ROOT / "sandbox"
LOGS = ROOT / "logs"


def main():
    label, kill_after, prompt_file = sys.argv[1], float(sys.argv[2]), sys.argv[3]
    prompt = pathlib.Path(prompt_file).read_text(encoding="utf-8").strip()
    cmd = [prompt if a == "{PROMPT}" else a for a in sys.argv[sys.argv.index("--") + 1:]]
    out_path, err_path = LOGS / f"{label}.stdout.txt", LOGS / f"{label}.stderr.txt"
    started = datetime.datetime.now().astimezone()
    with open(out_path, "wb") as out, open(err_path, "wb") as err:
        proc = subprocess.Popen(cmd, cwd=SANDBOX, stdin=subprocess.DEVNULL, stdout=out, stderr=err)
        try:
            proc.wait(timeout=kill_after)
            killed = False
        except subprocess.TimeoutExpired:
            kill = subprocess.run(["taskkill", "/T", "/F", "/PID", str(proc.pid)], capture_output=True)
            killed = True
            proc.wait(timeout=30)
    time.sleep(3)  # let any orphaned child finish writing, so leftovers are visible
    ended = datetime.datetime.now().astimezone()
    leftovers = subprocess.run(["tasklist", "/FI", f"IMAGENAME eq {pathlib.Path(cmd[0]).name}"],
                               capture_output=True, text=True, errors="replace").stdout
    summary = {
        "label": label,
        "started": started.isoformat(timespec="seconds"),
        "ended": ended.isoformat(timespec="seconds"),
        "killed_after_sec": kill_after if killed else None,
        "taskkill_output": kill.stdout.decode("cp949", "replace").strip() if killed else None,
        "exit_code": proc.returncode,
        "git_status_after": subprocess.run(["git", "status", "--porcelain"], cwd=SANDBOX,
                                           capture_output=True, text=True).stdout,
        "same_image_processes_after": leftovers.strip(),
    }
    (LOGS / f"{label}.summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2),
                                                encoding="utf-8")
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
