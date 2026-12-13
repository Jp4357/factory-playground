from fastapi import APIRouter, HTTPException, Response, status

from app.db import Db
from app.notes import service
from app.notes.schemas import Note, NoteIn

router = APIRouter(prefix="/notes", tags=["notes"])


@router.get("")
def list_notes(db: Db, q: str | None = None) -> list[Note]:
    return service.list_notes(db, q)


@router.post("", status_code=status.HTTP_201_CREATED)
def create_note(data: NoteIn, db: Db) -> Note:
    if not data.title.strip():
        raise HTTPException(status_code=422, detail="title must not be blank")
    return service.create_note(db, data)


@router.get("/{note_id}")
def get_note(note_id: int, db: Db) -> Note:
    note = service.get_note(db, note_id)
    if note is None:
        raise HTTPException(status_code=404, detail="note not found")
    return note


@router.delete("/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_note(note_id: int, db: Db) -> Response:
    if not service.delete_note(db, note_id):
        raise HTTPException(status_code=404, detail="note not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
