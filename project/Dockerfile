FROM python:3.12-slim

# Prevent Python from writing .pyc files
ENV PYTHONDONTWRITEBYTECODE=1
# Ensure logs are flushed immediately (important for Cloud Run)
ENV PYTHONUNBUFFERED=1

WORKDIR /app

# No compiler needed: every dependency ships prebuilt wheels for this image.
COPY requirements.txt .

RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Run as an unprivileged user, not root
RUN useradd --create-home --uid 10001 app
USER app

# Cloud Run listens on 8080
EXPOSE 8080

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8080"]
