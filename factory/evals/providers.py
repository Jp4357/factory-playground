"""Model providers for the eval harness: OpenAI, Gemini, and a mock for offline tests.

Stdlib only (urllib), so the harness runs in any Python 3.9+ without the
project's dependencies. A model is named `provider/model-id`, e.g.
`openai/gpt-4.1-mini` or `gemini/gemini-2.5-flash`.

Keys come from the environment (run.py loads .env files first):
  openai  OPENAI_API_KEY   (OPENAI_BASE_URL for Azure or an OpenAI-compatible gateway)
  gemini  GEMINI_API_KEY or GOOGLE_API_KEY
"""
import json
import os
import time
import urllib.error
import urllib.request


class MissingKey(Exception):
    pass


class ProviderError(Exception):
    pass


def _post(url, headers, body, timeout=90, retries=3):
    data = json.dumps(body).encode()
    for attempt in range(retries + 1):
        req = urllib.request.Request(url, data=data, method="POST",
                                     headers={"Content-Type": "application/json", **headers})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return json.loads(r.read().decode())
        except urllib.error.HTTPError as e:
            detail = e.read().decode(errors="replace")[:500]
            if e.code in (408, 409, 429, 500, 502, 503, 504) and attempt < retries:
                time.sleep(min(2 ** attempt * 2, 30))
                continue
            raise ProviderError(f"HTTP {e.code} from {url.split('?')[0]}: {detail}")
        except (urllib.error.URLError, TimeoutError) as e:
            if attempt < retries:
                time.sleep(min(2 ** attempt * 2, 30))
                continue
            raise ProviderError(f"request to {url.split('?')[0]} failed: {e}")


def split(model):
    if "/" not in model:
        raise ValueError(f"model '{model}' must be written provider/model-id")
    provider, mid = model.split("/", 1)
    return provider.lower(), mid


def required_key(model):
    provider, _ = split(model)
    return {"openai": ["OPENAI_API_KEY"], "gemini": ["GEMINI_API_KEY", "GOOGLE_API_KEY"]}.get(provider, [])


def has_key(model):
    names = required_key(model)
    return not names or any(os.environ.get(n) for n in names)


def complete(model, system, user, temperature=0.0, max_tokens=1024, json_mode=False):
    """One completion. Returns (text, usage) with usage = {"input": n, "output": n}."""
    provider, mid = split(model)
    if provider == "openai":
        return _openai(mid, system, user, temperature, max_tokens, json_mode)
    if provider == "gemini":
        return _gemini(mid, system, user, temperature, max_tokens, json_mode)
    if provider == "mock":
        return _mock(mid, system, user)
    raise ValueError(f"unknown provider '{provider}' in '{model}' (openai, gemini, mock)")


def _openai(mid, system, user, temperature, max_tokens, json_mode):
    key = os.environ.get("OPENAI_API_KEY")
    if not key:
        raise MissingKey("OPENAI_API_KEY")
    base = os.environ.get("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    messages = ([{"role": "system", "content": system}] if system else []) + [{"role": "user", "content": user}]
    body = {"model": mid, "messages": messages, "max_completion_tokens": max_tokens}
    if temperature is not None:
        body["temperature"] = temperature
    if json_mode:
        body["response_format"] = {"type": "json_object"}
    r = _post(f"{base}/chat/completions", {"Authorization": f"Bearer {key}"}, body)
    text = (r["choices"][0]["message"].get("content") or "")
    u = r.get("usage", {})
    return text, {"input": u.get("prompt_tokens", 0), "output": u.get("completion_tokens", 0)}


def _gemini(mid, system, user, temperature, max_tokens, json_mode):
    key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    if not key:
        raise MissingKey("GEMINI_API_KEY")
    base = os.environ.get("GEMINI_BASE_URL", "https://generativelanguage.googleapis.com/v1beta").rstrip("/")
    cfg = {"maxOutputTokens": max_tokens}
    if temperature is not None:
        cfg["temperature"] = temperature
    if json_mode:
        cfg["responseMimeType"] = "application/json"
    body = {"contents": [{"role": "user", "parts": [{"text": user}]}], "generationConfig": cfg}
    if system:
        body["systemInstruction"] = {"parts": [{"text": system}]}
    r = _post(f"{base}/models/{mid}:generateContent", {"x-goog-api-key": key}, body)
    cands = r.get("candidates") or []
    if not cands:
        reason = (r.get("promptFeedback") or {}).get("blockReason", "no candidates")
        raise ProviderError(f"gemini returned no answer: {reason}")
    parts = (cands[0].get("content") or {}).get("parts") or []
    text = "".join(p.get("text", "") for p in parts)
    u = r.get("usageMetadata", {})
    return text, {"input": u.get("promptTokenCount", 0), "output": u.get("candidatesTokenCount", 0)}


def _mock(mid, system, user):
    """Offline provider for testing the harness itself.
    mock/echo returns the user prompt; mock/judge-pass and mock/judge-fail return a judge verdict."""
    if mid == "echo":
        return user, {"input": len(user) // 4, "output": len(user) // 4}
    if mid == "judge-pass":
        return json.dumps({"score": 5, "reason": "mock pass"}), {"input": 10, "output": 10}
    if mid == "judge-fail":
        return json.dumps({"score": 1, "reason": "mock fail"}), {"input": 10, "output": 10}
    return f"mock:{mid}", {"input": 1, "output": 1}
