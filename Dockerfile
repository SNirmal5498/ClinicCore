FROM node:24-alpine

WORKDIR /app

ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY server.ts ./
COPY server ./server
COPY src/types.ts ./src/types.ts

EXPOSE 3000

CMD ["npm", "start"]
