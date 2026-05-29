from fastapi import FastAPI, Depends, HTTPException, status, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from typing import List
import fitz  # PyMuPDF

from .database import engine, Base, get_db
from .models import User, Document, Flashcard, QuizQuestion
from .schemas import (
    UserCreate, UserResponse, Token, DocumentResponse, 
    FlashcardResponse, QuizQuestionResponse
)
from .auth import hash_password, verify_password, create_access_token, get_current_user
from .ai_gen import generate_study_materials

Base.metadata.create_all(bind=engine)

app = FastAPI(title="AI Study Assistant API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
def read_root():
    return {"message": "Welcome to the AI Study Assistant API!"}

@app.post("/api/auth/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def register(user_data: UserCreate, db: Session = Depends(get_db)):
    existing_user = db.query(User).filter(User.email == user_data.email).first()
    if existing_user:
        raise HTTPException(status_code=400, detail="Email is already registered.")
    new_user = User(email=user_data.email, hashed_password=hash_password(user_data.password))
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    return new_user

@app.post("/api/auth/login", response_model=Token)
def login(user_data: UserCreate, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == user_data.email).first()
    if not user or not verify_password(user_data.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    return {"access_token": create_access_token(data={"sub": user.email}), "token_type": "bearer"}

@app.post("/api/documents/upload", response_model=DocumentResponse, status_code=status.HTTP_201_CREATED)
def upload_document(file: UploadFile = File(...), current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not (file.filename.endswith('.pdf') or file.filename.endswith('.txt')):
        raise HTTPException(status_code=400, detail="Unsupported format. Only PDF and TXT allowed.")
    
    extracted_text = ""
    if file.filename.endswith('.txt'):
        extracted_text = file.file.read().decode("utf-8")
    elif file.filename.endswith('.pdf'):
        pdf_document = fitz.open(stream=file.file.read(), filetype="pdf")
        for page in pdf_document:
            extracted_text += page.get_text()
        pdf_document.close()

    if not extracted_text.strip():
        raise HTTPException(status_code=400, detail="Could not extract readable text content.")

    new_doc = Document(user_id=current_user.id, filename=file.filename, extracted_text=extracted_text)
    db.add(new_doc)
    db.commit()
    db.refresh(new_doc)
    return new_doc

@app.get("/api/documents", response_model=List[DocumentResponse])
def get_user_documents(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.query(Document).filter(Document.user_id == current_user.id).all()

@app.delete("/api/documents/{document_id}")
def delete_document(document_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    doc = db.query(Document).filter(Document.id == document_id, Document.user_id == current_user.id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found or unauthorized.")
    db.delete(doc)
    db.commit()
    return {"detail": "Document and all related materials deleted successfully."}

@app.post("/api/documents/{document_id}/generate", status_code=status.HTTP_201_CREATED)
def generate_content(document_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    doc = db.query(Document).filter(Document.id == document_id, Document.user_id == current_user.id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document reference not found or unauthorized.")

    existing_cards = db.query(Flashcard).filter(Flashcard.document_id == document_id).first()
    if existing_cards:
        raise HTTPException(status_code=400, detail="Study content has already been generated for this item.")

    ai_data = generate_study_materials(doc.extracted_text)

    # Bulletproof Slicing Guard Rails: forces exactly max 5 rows into database tables
    for card in ai_data.get("flashcards", [])[:5]:
        db.add(Flashcard(document_id=doc.id, front=card["front"], back=card["back"]))

    for q in ai_data.get("quiz", [])[:5]:
        db.add(QuizQuestion(
            document_id=doc.id, question_text=q["question_text"],
            option_1=q["options"][0], option_2=q["options"][1],
            option_3=q["options"][2], option_4=q["options"][3],
            correct_answer_index=q["correct_answer_index"]
        ))
    db.commit()
    return {"detail": "Flashcards and quiz items successfully generated and stored."}

@app.get("/api/documents/{document_id}/flashcards", response_model=List[FlashcardResponse])
def get_document_flashcards(document_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    doc = db.query(Document).filter(Document.id == document_id, Document.user_id == current_user.id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Unauthorized access or invalid document identifier.")
    return db.query(Flashcard).filter(Flashcard.document_id == document_id).all()

@app.get("/api/documents/{document_id}/quiz", response_model=List[QuizQuestionResponse])
def get_document_quiz(document_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    doc = db.query(Document).filter(Document.id == document_id, Document.user_id == current_user.id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Unauthorized access or invalid document identifier.")
    return db.query(QuizQuestion).filter(QuizQuestion.document_id == document_id).all()