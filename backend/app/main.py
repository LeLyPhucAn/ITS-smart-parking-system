from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

load_dotenv(Path(__file__).resolve().parents[2] / ".env", override=True)

from app.api import allocation, auth, dashboard, reservations, sessions

app = FastAPI(title="ITS Smart Parking API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(dashboard.router)
app.include_router(reservations.router)
app.include_router(allocation.router)
app.include_router(sessions.router)


@app.get("/api/v1/health", tags=["system"])
def health():
    return {"status": "ok"}
