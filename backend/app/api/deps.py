from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.security import read_token
from app.db.session import db_session
from app.models import User

bearer = HTTPBearer(auto_error=False)


def current_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer), db: Session = Depends(db_session)):
    if credentials is None:
        raise HTTPException(401, "Vui lòng đăng nhập")
    claims = read_token(credentials.credentials)
    user = db.get(User, claims.get("sub")) if claims else None
    if user is None:
        raise HTTPException(401, "Phiên đăng nhập hết hạn hoặc không hợp lệ")
    return user


def admin_user(user: User = Depends(current_user)):
    if user.role != "admin":
        raise HTTPException(403, "Chức năng này chỉ dành cho admin")
    return user
