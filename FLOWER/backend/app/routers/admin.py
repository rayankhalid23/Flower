from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import platform_admin
from ..models import Booking, Provider, User
from ..schemas import AdminProviderUpdate

router = APIRouter(prefix="/api/admin", tags=["admin"], dependencies=[Depends(platform_admin)])


@router.get("/providers")
def providers(db: Session = Depends(get_db)):
    out = []
    for p in db.scalars(select(Provider).order_by(Provider.id)).all():
        out.append({
            "id": p.id, "slug": p.slug, "name": p.name, "status": p.status,
            "trial_ends_at": p.trial_ends_at.isoformat() if p.trial_ends_at else None,
            "bookings": db.scalar(select(func.count(Booking.id)).where(Booking.provider_id == p.id)),
            "owner_phone": db.scalar(select(User.phone).where(User.provider_id == p.id)),
        })
    return out


@router.patch("/providers/{pid}")
def set_status(pid: int, body: AdminProviderUpdate, db: Session = Depends(get_db)):
    p = db.get(Provider, pid)
    if not p:
        raise HTTPException(404, "غير موجود")
    p.status = body.status
    db.commit()
    return {"id": p.id, "status": p.status}
