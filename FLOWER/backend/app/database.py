from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import DATABASE_URL

_kwargs = {"connect_args": {"check_same_thread": False}} if DATABASE_URL.startswith("sqlite") else {"pool_pre_ping": True}
engine = create_engine(DATABASE_URL, **_kwargs)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def add_missing_columns() -> None:
    """ترقية بسيطة لقواعد أُنشئت قبل إعدادات التخصيص (إلى أن نضيف Alembic)."""
    cols = {c["name"] for c in inspect(engine).get_columns("providers")}
    if "settings" not in cols:
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE providers ADD COLUMN settings JSON"))


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
