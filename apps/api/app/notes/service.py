"""Notes business logic. Routers call these; they don't touch SQL themselves."""

import sqlite3

from app.notes.schemas import Note, NoteIn


def _to_note(row: sqlite3.Row) -> Note:
    return Note(id=row["id"], title=row["title"], body=row["body"], created_at=row["created_at"])


def _like_escape(s: str) -> str:
    """Escape LIKE wildcards so they match literally (used with ESCAPE '\\')."""
    return s.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def list_notes(db: sqlite3.Connection, q: str | None = None) -> list[Note]:
    term = (q or "").strip()
    if not term:
        rows = db.execute("SELECT * FROM notes ORDER BY id DESC").fetchall()
    else:
        pattern = f"%{_like_escape(term)}%"
        rows = db.execute(
            "SELECT * FROM notes"
            " WHERE title LIKE ? ESCAPE '\\' OR body LIKE ? ESCAPE '\\'"
            " ORDER BY id DESC",
            (pattern, pattern),
        ).fetchall()
    return [_to_note(r) for r in rows]


def get_note(db: sqlite3.Connection, note_id: int) -> Note | None:
    row = db.execute("SELECT * FROM notes WHERE id = ?", (note_id,)).fetchone()
    return _to_note(row) if row else None


def create_note(db: sqlite3.Connection, data: NoteIn) -> Note:
    cur = db.execute(
        "INSERT INTO notes (title, body) VALUES (?, ?)", (data.title.strip(), data.body)
    )
    db.commit()
    note = get_note(db, int(cur.lastrowid or 0))
    assert note is not None
    return note


def delete_note(db: sqlite3.Connection, note_id: int) -> bool:
    cur = db.execute("DELETE FROM notes WHERE id = ?", (note_id,))
    db.commit()
    return cur.rowcount > 0
