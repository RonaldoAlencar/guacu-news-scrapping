FROM mcr.microsoft.com/playwright:v1.66.0-noble AS builder
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --ignore-scripts
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM mcr.microsoft.com/playwright:v1.66.0-noble
WORKDIR /app
ENV NODE_ENV=production
ENV TZ=America/Sao_Paulo
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
COPY package.json package-lock.json* ./
RUN npm install --omit=dev --ignore-scripts
COPY --from=builder /app/dist ./dist
# Roda sem root: o Chromium abre sites de terceiros e usa --no-sandbox.
USER pwuser
EXPOSE 3000
CMD ["node", "dist/main.js"]
