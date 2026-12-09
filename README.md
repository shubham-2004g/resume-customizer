# Resume Customizer

Paste a job description, upload your resume (PDF or DOCX), and get a version of the resume tailored to that job. It only rewrites what is already in your resume and never adds skills you do not have.

Available as a **web app** (Next.js) and a **mobile app** (React Native / Expo), both using the same FastAPI backend.

**Live web app:** https://resume-customizer-blond.vercel.app
**Backend API:** https://resume-customizer-e72u.onrender.com (docs at `/docs`)

> The backend runs on Render's free plan. It sleeps after 15 minutes of no use, so the first request can take about 50 seconds.

## Features

- Job description box with validation (50 to 10,000 characters)
- PDF or DOCX upload (drag and drop on web), with file name and size shown, max 5 MB
- Text extraction on the backend (pdfplumber for PDF, python-docx for DOCX)
- AI output: rewritten summary, matching skills, bullets reordered by relevance, missing keyword suggestions
- Keyword match score
- Compare with original (shows the original bullets)
- Download the result as PDF or DOCX (web), save or share as PDF or DOCX (mobile)
- Error handling: wrong file type, file too large, empty or unreadable file, short job description, AI service busy, server not reachable

## Tech stack

| Part | Technology |
| --- | --- |
| Web frontend | Next.js (App Router), TypeScript, Tailwind CSS, jsPDF, docx |
| Mobile app | React Native, Expo, TypeScript, expo-document-picker, expo-print, expo-sharing, docx |
| Backend | Python, FastAPI, pdfplumber, python-docx |
| AI | Google Gemini through the `google-genai` SDK, with a structured JSON schema (pydantic) |
| Hosting | Vercel (web), Render (backend) |

## How it works

1. The client sends the job description and resume file to `POST /customize`.
2. The backend checks file type, size and text, then extracts the resume text.
3. The text and job description go to Gemini with strict rules: use only facts from the resume, never invent skills, and put missing skills only in `missing_keywords`.
4. Gemini returns structured JSON. The backend checks it with pydantic and adds `match_score = matching / (matching + missing) * 100`.
5. The web or mobile app shows the result and builds the PDF or DOCX on the device.

### Handling Gemini overload

Gemini sometimes returns 503 or 504 when it is busy. The backend tries several models in turn (`gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-flash-lite-latest`, `gemini-2.5-flash-lite`) for two rounds, with a total time limit of 110 seconds. If all of them fail, the user sees a clear "AI service is busy" message instead of a crash. The model list can be changed with the `GEMINI_MODELS` environment variable.

## Mobile app (React Native / Expo)

The mobile client is in the `mobile` folder. It lets you paste a job description, pick a PDF or DOCX resume, see the match score, skills and rewritten resume, and save or share the result as PDF or DOCX. Before sending the resume it wakes the free backend with a `/health` call, and it uploads the file with `XMLHttpRequest` because the newer Expo `fetch` does not accept React Native file parts.

```bash
cd mobile
npm install
npx expo start
```

Scan the QR code with the Expo Go app (Android or iOS). The app calls the live backend, so no local server is needed. I built this mobile client for this assignment while learning React Native.

## Run the web app locally

You need Node.js 20+ and Python 3.11+.

### Backend

```bash
cd backend
python -m venv venv
venv\Scripts\activate          # Windows (on Mac/Linux: source venv/bin/activate)
python -m pip install -r requirements.txt
```

Create `backend/.env`:

```
GEMINI_API_KEY=your_key_here
```

Get a free key at https://aistudio.google.com/apikey. Then start the server:

```bash
python -m uvicorn main:app --port 8001
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:3000. The frontend calls `http://127.0.0.1:8001` by default. To use another backend, set `NEXT_PUBLIC_API_URL`.

## Environment variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Backend | Gemini API key |
| `FRONTEND_ORIGINS` | Backend | Comma separated list of allowed origins for CORS |
| `GEMINI_MODELS` | Backend (optional) | Comma separated model list to try in order |
| `NEXT_PUBLIC_API_URL` | Web frontend | Backend URL |

## Project structure

```
backend/
  main.py          API routes, validation, CORS, match score
  ai.py            Gemini prompt, schema and model fallback
  parser.py        PDF and DOCX text extraction
  requirements.txt
frontend/app/
  page.tsx         Upload form, validation, API call
  Results.tsx      Score, skills, keywords, resume view
  download.ts      PDF and DOCX export
mobile/
  App.tsx          Mobile screen: upload, result, PDF and DOCX export
```

## Limitations

- Scanned (image only) PDFs are not supported because there is no OCR.
- The web PDF export supports basic characters only.
- The free Gemini tier may use submitted data to improve Google products, so do not use real confidential resumes in production.
- Render free plan cold start of about 50 seconds.
- The mobile app was tested on Android with Expo Go.

## Possible improvements

Cover letter generation, ATS score, multiple versions, login, and streaming responses.

## AI tools used

- Claude (Anthropic) helped with planning, code review and debugging during development.
- Google Gemini is used inside the app for resume customization.