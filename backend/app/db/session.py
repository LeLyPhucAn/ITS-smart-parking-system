import os
from pathlib import Path
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.base import Base

load_dotenv(Path(__file__).resolve().parents[3] / ".env", override=True)
DATABASE_URL = os.getenv("DATABASE_URL", "postgresql+psycopg://parking_app:change_me_local@localhost:5433/smart_parking")
engine = create_engine(DATABASE_URL, pool_pre_ping=True)
Sessions = sessionmaker(engine, expire_on_commit=False)

def db_session():
    with Sessions() as db:
        yield db
