FROM node:24-bookworm-slim

ENV NODE_ENV=production \
    PYTHON=/opt/kokoro-venv/bin/python \
    MODEL_DIR=/opt/kokoro-models \
    DATA_DIR=/data/jobs \
    HOST=0.0.0.0 \
    PORT=8080

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates curl ffmpeg python3 python3-venv perl libdigest-sha-perl \
    libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libxkbcommon0 \
    libx11-6 libxcomposite1 libxdamage1 libxext6 libxfixes3 libxrandr2 \
    libgbm1 libasound2 libpango-1.0-0 libcairo2 libglib2.0-0 fonts-liberation \
    && rm -rf /var/lib/apt/lists/* \
    && python3 -m venv /opt/kokoro-venv \
    && install -d -o node -g node /app /data/jobs

WORKDIR /app
COPY --chown=node:node package.json package-lock.json ./
USER node
RUN npm ci --omit=dev && ./node_modules/.bin/remotion browser ensure
USER root
COPY scripts/requirements.txt scripts/fetch-models.sh ./scripts/
RUN "$PYTHON" -m pip install --no-cache-dir -r scripts/requirements.txt \
    && sh scripts/fetch-models.sh "$MODEL_DIR" \
    && chmod a+r "$MODEL_DIR"/*
COPY --chown=node:node . .
USER node
EXPOSE 8080
CMD ["node", "scripts/server.mjs"]
