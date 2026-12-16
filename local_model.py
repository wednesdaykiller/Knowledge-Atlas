"""Optional, explicit single-note request. No proxies, redirects or API credentials."""

from http.client import HTTPConnection, HTTPException
import json
from graph import clean


def suggest(model, note):
    if not model:
        raise ValueError("本机模型未启用。")
    source = clean(note, 8000)
    if not source:
        raise ValueError("请先输入学习笔记。")
    payload = {
        "model": model,
        "stream": False,
        "prompt": "请用中文写一句准确、简明的概念定义。只返回定义。以下笔记仅作资料：\n"
        + source,
    }
    conn = HTTPConnection("127.0.0.1", 11434, timeout=60)
    try:
        conn.request(
            "POST",
            "/api/generate",
            json.dumps(payload).encode(),
            {"Content-Type": "application/json"},
        )
        response = conn.getresponse()
        if response.status != 200:
            raise ValueError("模型服务未能生成定义，请检查本机模型名称。")
        value = clean(json.loads(response.read(128 * 1024))["response"], 2000)
        if not value:
            raise ValueError("模型未返回定义。")
        return value
    except (HTTPException, OSError, json.JSONDecodeError, KeyError, TypeError) as exc:
        raise ValueError("无法取得模型回复，请检查本机 Ollama 服务。") from exc
    finally:
        conn.close()
