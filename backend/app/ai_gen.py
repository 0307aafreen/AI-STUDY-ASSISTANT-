import os
import json
import httpx
from fastapi import HTTPException

OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY")

def generate_study_materials(text_content: str) -> dict:
    if not OPENROUTER_API_KEY:
        raise HTTPException(status_code=500, detail="OpenRouter API Key configuration is missing.")

    url = "https://openrouter.ai/api/v1/chat/completions"
    headers = {
        "Authorization": f"Bearer {OPENROUTER_API_KEY}",
        "Content-Type": "application/json"
    }

    system_prompt = (
        "You are an expert educational AI assistant. Analyze the provided text and generate study materials.\n"
        "You MUST generate exactly:\n"
        "1. Exactly 5 flashcards containing factual conceptual definitions ('front' and 'back').\n"
        "2. Exactly 5 multiple-choice quiz questions containing 4 options strings and a 'correct_answer_index' (0 to 3).\n\n"
        "Your response MUST be raw, valid JSON only matching this schema exactly. Do not wrap it in markdown codeblocks:\n"
        "{\n"
        '  "flashcards": [{"front": "string", "back": "string"}],\n'
        '  "quiz": [{"question_text": "string", "options": ["str1", "str2", "str3", "str4"], "correct_answer_index": 0}]\n'
        "}"
    )

    # Using the universal router string to automatically select a fast, online free model tier
    payload = {
        "model": "openrouter/free",
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": f"Analyze this material and produce the JSON output arrays:\n\n{text_content[:4000]}"}
        ]
    }

    try:
        with httpx.Client(timeout=45.0) as client:
            response = client.post(url, headers=headers, json=payload)
            response.raise_for_status()
            
            result = response.json()
            raw_content = result["choices"][0]["message"]["content"].strip()
            
            # Cleanly isolate the raw structured JSON elements out of the response stream
            start_idx = raw_content.find('{')
            end_idx = raw_content.rfind('}')
            if start_idx != -1 and end_idx != -1:
                raw_content = raw_content[start_idx:end_idx+1]
            
            return json.loads(raw_content)
    except json.JSONDecodeError:
        raise HTTPException(status_code=502, detail="AI output format congestion. Please click 'Generate AI Tools' again to rebuild rows.")
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Failed communicating with AI engine: {str(e)}")