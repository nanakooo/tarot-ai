"""轻量入口。复用正式聊天接口，最后挂载 React 产物，避免静态路由截获 API。"""

import mimetypes
from pathlib import Path

from fastapi import FastAPI
from agent.app.body_limit import ChatBodyLimit
from fastapi.staticfiles import StaticFiles

from agent.app.routes.chat import router

mimetypes.add_type("image/webp", ".webp")
app = FastAPI(title="牌语轻量版")
app.add_middleware(ChatBodyLimit)
app.include_router(router)
dist = Path(__file__).resolve().parents[1] / "frontend/dist"
if dist.is_dir():
    app.mount("/", StaticFiles(directory=dist, html=True), name="frontend")
