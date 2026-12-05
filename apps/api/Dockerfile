FROM node:22-alpine
WORKDIR /app
COPY apps/api/package.json ./
RUN npm install --omit=dev
COPY apps/api/src ./src
COPY apps/api/test ./test
EXPOSE 4000
CMD ["node", "src/server.js"]
