FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY bin ./bin
RUN chmod +x /app/bin/hopbase-mcp.mjs
ENTRYPOINT ["node", "/app/bin/hopbase-mcp.mjs"]
