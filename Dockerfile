FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
ARG VITE_SERVICE_MODE=demo
ARG VITE_LIVE_API_ENABLED=false
ENV VITE_SERVICE_MODE=$VITE_SERVICE_MODE
ENV VITE_LIVE_API_ENABLED=$VITE_LIVE_API_ENABLED
RUN npm run build
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
