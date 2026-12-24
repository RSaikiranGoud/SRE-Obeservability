FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt ./
COPY sentinel_gateway ./sentinel_gateway
RUN pip install --no-cache-dir -r requirements.txt && useradd --uid 10002 --create-home gateway
USER 10002:10002
EXPOSE 8081
CMD ["uvicorn", "sentinel_gateway.main:app", "--host", "0.0.0.0", "--port", "8081", "--workers", "1"]
