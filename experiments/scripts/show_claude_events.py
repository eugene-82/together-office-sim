"""Print a compact view of a Claude Code stream-json log (for results.md excerpts)."""
import json, sys
for line in open(sys.argv[1], encoding='utf-8'):
    line = line.strip()
    if not line:
        continue
    e = json.loads(line)
    t, st = e.get('type'), e.get('subtype')
    if t == 'system' and st == 'init':
        print('system/init', json.dumps({k: e.get(k) for k in ('session_id', 'model', 'permissionMode', 'cwd', 'claude_code_version')}, ensure_ascii=False))
    elif t in ('assistant', 'user'):
        content = e['message']['content']
        for c in content if isinstance(content, list) else [{'type': 'text', 'text': content}]:
            print(t, json.dumps(c, ensure_ascii=False)[:700])
        if 'tool_use_result' in e:
            print('  tool_use_result:', json.dumps(e['tool_use_result'], ensure_ascii=False)[:900])
    elif t == 'result':
        print('RESULT', json.dumps({k: e.get(k) for k in ('subtype', 'is_error', 'terminal_reason', 'result', 'session_id', 'num_turns', 'duration_ms', 'total_cost_usd', 'permission_denials', 'usage')}, ensure_ascii=False)[:1800])
    elif t == 'system' and st == 'commands_changed':
        print('system/commands_changed (omitted)')
    else:
        print(t, st, json.dumps(e, ensure_ascii=False)[:400])
