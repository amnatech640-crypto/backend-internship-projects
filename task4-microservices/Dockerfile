FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY shared ./shared
COPY services ./services
ARG SERVICE
ENV SERVICE=${SERVICE}
USER node
CMD ["sh", "-c", "node services/${SERVICE}/index.js"]