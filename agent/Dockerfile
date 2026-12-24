# 构建上下文为项目根目录，便于和轻量版共享同一个 SQLite 文件。
FROM python:3.12-slim
WORKDIR /srv
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY agent/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
COPY agent/app ./agent/app
COPY knowledge/cards_seed.json ./knowledge/cards_seed.json
COPY preview_app/data/tarot_kb.db ./preview_app/data/tarot_kb.db
RUN mkdir -p /srv/runtime && chown 10001:10001 /srv/runtime && chmod 700 /srv/runtime
USER 10001:10001
EXPOSE 8000
# 完整版不对宿主机发布 8000，仅接收容器网络内 Nginx 转发的请求。
CMD ["uvicorn", "agent.app.main:app", "--host", "0.0.0.0", "--port", "8000", "--forwarded-allow-ips", "*"]
