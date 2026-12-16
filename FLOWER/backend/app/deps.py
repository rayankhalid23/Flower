from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .database import get_db
from .models import Provider, User
from .security import read_token

bearer = HTTPBearer(auto_error=False)


def current_user(
    cred: HTTPAuthorizationCredentials | None = Depends(bearer), db: Session = Depends(get_db)
) -> User:
    uid = read_token(cred.credentials) if cred else None
    user = db.get(User, uid) if uid else None
    if not user:
        raise HTTPException(401, "يلزم تسجيل الدخول")
    return user


def current_provider(user: User = Depends(current_user), db: Session = Depends(get_db)) -> Provider:
    """provider_id يُؤخذ من هوية المستخدم في التوكن فقط، لا من أي معامل في الطلب."""
    provider = db.get(Provider, user.provider_id) if user.provider_id else None
    if not provider:
        raise HTTPException(403, "هذا الحساب ليس مزوّد خدمة")
    if provider.status == "suspended":
        raise HTTPException(403, "الحساب موقوف")
    return provider


def platform_admin(user: User = Depends(current_user)) -> User:
    if not user.is_platform_admin:
        raise HTTPException(403, "للأدمن فقط")
    return user
