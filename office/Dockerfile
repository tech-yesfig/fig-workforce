# Build from the repository root: docker build -f office/Dockerfile .
FROM node:24-slim AS build
WORKDIR /office
COPY office/package.json office/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY office/ ./
RUN npm run build

FROM nginx:1.29-alpine
COPY --from=build /office/dist /usr/share/nginx/html
COPY infra/nginx.conf /etc/nginx/conf.d/default.conf
