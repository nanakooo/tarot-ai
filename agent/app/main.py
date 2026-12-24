"""FastAPI 入口：装配路由。"""

from fastapi import FastAPI
from agent.app.body_limit import ChatBodyLimit

from .routes.chat import router as chat_router

app = FastAPI(title="牌语塔罗 Agent", version="1.0.0")
app.add_middleware(ChatBodyLimit)
app.include_router(chat_router)


@app.get("/")
def read_root():
    return {"message": "Tarot Agent Service is running"}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)
