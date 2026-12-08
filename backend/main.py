import logging
import os

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from google.genai import errors

from ai import customize
from parser import extract_docx, extract_pdf

app = FastAPI(title="Resume Customizer API")

# Browser sirf in addresses se website ko API call karne deta hai.
ORIGINS = os.getenv("FRONTEND_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
app.add_middleware(
    CORSMiddleware,
    allow_origins=ORIGINS.split(","),
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

MAX_SIZE = 5 * 1024 * 1024
EXTRACTORS = {".pdf": extract_pdf, ".docx": extract_docx}


def read_resume(file: UploadFile) -> str:
    name = file.filename or ""
    ext = "." + name.rsplit(".", 1)[-1].lower()
    if ext not in EXTRACTORS:
        raise HTTPException(400, "Only PDF or DOCX files are allowed.")

    data = file.file.read(MAX_SIZE + 1)
    if len(data) > MAX_SIZE:
        raise HTTPException(413, "File is too large. Maximum size is 5 MB.")

    try:
        text = EXTRACTORS[ext](data).strip()
    except Exception:
        raise HTTPException(400, "Could not read this file. It may be damaged.")

    if not text:
        raise HTTPException(422, "No text found. Scanned resumes are not supported.")
    return text


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/customize")
def customize_resume(file: UploadFile = File(...), job_description: str = Form("")):
    jd = job_description.strip()
    if len(jd) < 50:
        raise HTTPException(400, "Job description is too short. Enter at least 50 characters.")
    if len(jd) > 10000:
        raise HTTPException(400, "Job description is too long. Maximum is 10,000 characters.")

    resume = read_resume(file)

    try:
        result = customize(resume, jd)
    except errors.APIError as e:
        logging.exception("Gemini API error")
        if e.code in (429, 503):
            raise HTTPException(503, "The AI service is busy right now. Please try again in a minute.")
        raise HTTPException(502, "AI service failed. Please try again.")
    except Exception:
        logging.exception("Customization failed")
        raise HTTPException(502, "Could not customize the resume. Please try again.")

    matched = len(result.matching_skills)
    total = matched + len(result.missing_keywords)
    score = round(matched * 100 / total) if total else 0

    return {**result.model_dump(), "match_score": score}