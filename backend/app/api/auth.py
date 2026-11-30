from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import current_user
from app.core.security import issue_token, verify_password
from app.db.session import db_session
from app.models import User
from app.schemas import LoginInput

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


@router.post("/login")
def login(payload: LoginInput, db: Session = Depends(db_session)):
    user = db.scalar(select(User).where(User.email == payload.email.lower().strip()))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(401, "Email hoặc mật khẩu không đúng")
    return {"access_token": issue_token(user.id, user.role), "token_type": "bearer", "user": user_out(user)}


@router.get("/me")
def who_am_i(user: User = Depends(current_user)):
    return user_out(user)


def user_out(user: User):
    return {"id": user.id, "name": user.name, "email": user.email, "role": user.role, "phone": user.phone}
