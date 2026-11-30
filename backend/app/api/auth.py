import secrets
import time

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import current_user
from app.core.security import hash_password, issue_token, verify_password
from app.db.session import db_session
from app.models import User
from app.schemas import ForgotPasswordInput, LoginInput, RegisterInput, ResetPasswordInput

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])

# In-memory OTP store for academic demo password recovery: email -> (code, expires_at)
_RESET_CODES: dict[str, tuple[str, float]] = {}


@router.post("/login")
def login(payload: LoginInput, db: Session = Depends(db_session)):
    user = db.scalar(select(User).where(User.email == payload.email.lower().strip()))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(401, "Email hoặc mật khẩu không đúng")
    if payload.portal == "admin" and user.role != "admin":
        raise HTTPException(403, "Tài khoản này không có quyền Quản trị viên")
    if payload.portal == "user" and user.role == "admin":
        raise HTTPException(403, "Tài khoản Quản trị viên vui lòng đăng nhập tại cổng Admin")
    return {"access_token": issue_token(user.id, user.role), "token_type": "bearer", "user": user_out(user)}


@router.post("/register", status_code=201)
def register(payload: RegisterInput, db: Session = Depends(db_session)):
    email = payload.email.lower().strip()
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(409, "Email này đã được đăng ký")
    user = User(
        name=payload.name.strip(),
        email=email,
        phone=payload.phone.strip(),
        password_hash=hash_password(payload.password),
        role="user",
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return {"access_token": issue_token(user.id, user.role), "token_type": "bearer", "user": user_out(user)}


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordInput, db: Session = Depends(db_session)):
    email = payload.email.lower().strip()
    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        raise HTTPException(404, "Không tìm thấy tài khoản với email này")
    if user.role == "admin":
        raise HTTPException(403, "Tài khoản Quản trị viên không hỗ trợ khôi phục qua cổng công khai")
    code = f"{secrets.randbelow(900000) + 100000}"
    _RESET_CODES[email] = (code, time.time() + 600)
    return {
        "message": "Đã tạo mã xác nhận khôi phục mật khẩu (hiệu lực 10 phút)",
        "demo_code": code,
    }


@router.post("/reset-password")
def reset_password(payload: ResetPasswordInput, db: Session = Depends(db_session)):
    email = payload.email.lower().strip()
    entry = _RESET_CODES.get(email)
    if not entry or entry[1] < time.time() or entry[0] != payload.code.strip():
        raise HTTPException(400, "Mã xác nhận không đúng hoặc đã hết hạn")
    user = db.scalar(select(User).where(User.email == email))
    if user is None or user.role == "admin":
        raise HTTPException(403, "Không thể đặt lại mật khẩu cho tài khoản này")
    user.password_hash = hash_password(payload.new_password)
    db.commit()
    _RESET_CODES.pop(email, None)
    return {"message": "Đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới."}


@router.get("/me")
def who_am_i(user: User = Depends(current_user)):
    return user_out(user)


def user_out(user: User):
    return {"id": user.id, "name": user.name, "email": user.email, "role": user.role, "phone": user.phone}
