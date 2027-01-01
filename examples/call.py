"""Python 3.9+. Use ask(messages) in a backend. The script demo stays offline."""
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def ask(messages, *, system=None, checkpoint="", demo=False):
    command = ["node", "--env-file-if-exists=.env", "bridge.js"]
    if demo:
        command = ["node", "bridge.js", "--demo"]
    request = {"messages": messages, "checkpoint": checkpoint}
    if system is not None:
        request["system"] = system
    result = subprocess.run(command, cwd=ROOT, capture_output=True,
                            input=json.dumps(request, ensure_ascii=False),
                            encoding="utf-8", timeout=240)
    if result.returncode:
        raise RuntimeError("Pi Move 调用失败。请检查服务端渠道配置和请求格式")
    return json.loads(result.stdout)


if __name__ == "__main__":
    print(ask([{"role": "user", "content": "今天画什么？"}], demo=True))
