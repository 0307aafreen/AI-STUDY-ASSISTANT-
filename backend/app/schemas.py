from pydantic import BaseModel
from datetime import datetime
from typing import List, Optional

class UserCreate(BaseModel):
    email: str
    password: str

class UserResponse(BaseModel):
    id: int
    email: str
    created_at: datetime
    class Config:
        from_attributes = True

class Token(BaseModel):
    access_token: str
    token_type: str

class TokenData(BaseModel):
    email: Optional[str] = None

class DocumentResponse(BaseModel):
    id: int
    filename: str
    upload_timestamp: datetime
    class Config:
        from_attributes = True

class FlashcardResponse(BaseModel):
    id: int
    document_id: int
    front: str
    back: str
    class Config:
        from_attributes = True

class QuizQuestionResponse(BaseModel):
    id: int
    document_id: int
    question_text: str
    option_1: str
    option_2: str
    option_3: str
    option_4: str
    correct_answer_index: int
    class Config:
        from_attributes = True