from fastapi.testclient import TestClient


def test_health(client: TestClient) -> None:
    assert client.get("/health").json() == {"status": "ok"}


def test_empty_list(client: TestClient) -> None:
    assert client.get("/notes").json() == []


def test_create_and_get(client: TestClient) -> None:
    res = client.post("/notes", json={"title": "Groceries", "body": "milk"})
    assert res.status_code == 201
    note = res.json()
    assert note["title"] == "Groceries"
    assert note["body"] == "milk"
    assert note["created_at"]
    assert client.get(f"/notes/{note['id']}").json() == note


def test_list_newest_first(client: TestClient) -> None:
    client.post("/notes", json={"title": "first"})
    client.post("/notes", json={"title": "second"})
    titles = [n["title"] for n in client.get("/notes").json()]
    assert titles == ["second", "first"]


def test_title_required(client: TestClient) -> None:
    assert client.post("/notes", json={"title": ""}).status_code == 422
    assert client.post("/notes", json={"title": "   "}).status_code == 422
    assert client.post("/notes", json={"body": "no title"}).status_code == 422


def test_missing_note_is_404(client: TestClient) -> None:
    assert client.get("/notes/999").status_code == 404


def test_delete(client: TestClient) -> None:
    note = client.post("/notes", json={"title": "temp"}).json()
    assert client.delete(f"/notes/{note['id']}").status_code == 204
    assert client.get(f"/notes/{note['id']}").status_code == 404
    assert client.delete(f"/notes/{note['id']}").status_code == 404


def _titles(client: TestClient, q: str) -> list[str]:
    res = client.get("/notes", params={"q": q})
    assert res.status_code == 200
    return [n["title"] for n in res.json()]


def test_search_matches_title(client: TestClient) -> None:
    client.post("/notes", json={"title": "Groceries"})
    client.post("/notes", json={"title": "Work"})
    assert _titles(client, "groc") == ["Groceries"]


def test_search_matches_body(client: TestClient) -> None:
    client.post("/notes", json={"title": "A", "body": "buy milk"})
    client.post("/notes", json={"title": "B", "body": "call mum"})
    assert _titles(client, "milk") == ["A"]


def test_search_ignores_case(client: TestClient) -> None:
    client.post("/notes", json={"title": "A", "body": "buy milk"})
    client.post("/notes", json={"title": "GROCERIES"})
    assert _titles(client, "MILK") == ["A"]
    assert _titles(client, "groc") == ["GROCERIES"]


def test_search_results_newest_first(client: TestClient) -> None:
    client.post("/notes", json={"title": "milk one"})
    client.post("/notes", json={"title": "other"})
    client.post("/notes", json={"title": "milk two"})
    assert _titles(client, "milk") == ["milk two", "milk one"]


def test_blank_search_returns_everything(client: TestClient) -> None:
    client.post("/notes", json={"title": "first"})
    client.post("/notes", json={"title": "second"})
    assert _titles(client, "") == ["second", "first"]
    assert _titles(client, "  ") == ["second", "first"]


def test_search_strips_whitespace(client: TestClient) -> None:
    client.post("/notes", json={"title": "milk"})
    client.post("/notes", json={"title": "other"})
    assert _titles(client, "  milk ") == ["milk"]


def test_search_without_match_is_empty(client: TestClient) -> None:
    client.post("/notes", json={"title": "Groceries"})
    assert _titles(client, "zzz") == []


def test_search_matches_wildcards_literally(client: TestClient) -> None:
    for title in ["50% off", "500 apples", "a_b", "axb", "back\\slash"]:
        client.post("/notes", json={"title": title})
    assert _titles(client, "50%") == ["50% off"]
    assert _titles(client, "a_b") == ["a_b"]
    assert _titles(client, "%") == ["50% off"]
    assert _titles(client, "_") == ["a_b"]
    assert _titles(client, "\\") == ["back\\slash"]
