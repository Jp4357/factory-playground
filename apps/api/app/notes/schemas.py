from pydantic import BaseModel, Field


class NoteIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    body: str = Field(default="", max_length=20_000)


class Note(BaseModel):
    id: int
    title: str
    body: str
    created_at: str
