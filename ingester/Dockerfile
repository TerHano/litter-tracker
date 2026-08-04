# Build context is the repo root, so the migrations directory comes along.
FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    MIGRATIONS_DIR=/app/db/migrations

WORKDIR /app

COPY ingester/pyproject.toml /app/ingester/
COPY ingester/litter_ingester /app/ingester/litter_ingester
COPY db /app/db

RUN pip install --no-cache-dir /app/ingester

CMD ["python", "-m", "litter_ingester.main"]
