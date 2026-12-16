from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from . import config
from .database import Base, add_missing_columns, engine
from .routers import admin, auth, provider, public


def create_app() -> FastAPI:
    app = FastAPI(title="Freelancer Platform API")
    Base.metadata.create_all(engine)
    add_missing_columns()
    config.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

    for r in (auth.router, provider.router, public.router, admin.router):
        app.include_router(r)

    @app.get("/api/health")
    def health():
        return {"ok": True}

    app.mount("/media", StaticFiles(directory=config.UPLOAD_DIR), name="media")

    @app.get("/u/{slug}", include_in_schema=False)
    def public_shell(slug: str):
        page = config.WEB_DIR / "p.html"
        if not page.exists():
            raise HTTPException(404)
        return FileResponse(page)

    if config.WEB_DIR.exists():
        app.mount("/", StaticFiles(directory=config.WEB_DIR, html=True), name="web")
    return app


app = create_app()
