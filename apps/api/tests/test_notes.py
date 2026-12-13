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
