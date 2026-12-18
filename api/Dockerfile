# Build from the repository root: docker build -f api/Dockerfile .
FROM python:3.13-slim
COPY --from=ghcr.io/astral-sh/uv:0.13 /uv /usr/local/bin/uv
ENV UV_LINK_MODE=copy UV_COMPILE_BYTECODE=1
WORKDIR /app/api
COPY api/pyproject.toml api/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY api/ ./
RUN uv sync --frozen --no-dev
COPY agents /app/agents
COPY config /app/config
COPY knowledge /app/knowledge
COPY evals /app/evals
RUN useradd --system --home /app workforce && chown -R workforce /app
USER workforce
EXPOSE 8000
CMD ["uv", "run", "--no-sync", "workforce", "serve", "--host", "0.0.0.0", "--port", "8000"]
