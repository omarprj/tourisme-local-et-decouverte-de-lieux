FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && mkdir courriers && chown node:node courriers
COPY src ./src
COPY scripts ./scripts
# L'API n'a pas besoin des droits root.
USER node
EXPOSE 3000
CMD ["node", "src/server.js"]
