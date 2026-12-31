# Stage 1: Build (bundle + minify JS)
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY build.mjs index.prod.html ./
COPY src/ ./src/
RUN npm run build

# Stage 2: Serve
FROM nginx:alpine

RUN rm /etc/nginx/conf.d/default.conf
COPY nginx.conf /etc/nginx/conf.d/rescramble.conf

# Page, bundle and version.json, then what goes with them
COPY --from=build /app/dist/ /usr/share/nginx/html/
COPY privacy.html how-to-play.html 404.html manifest.json robots.txt sitemap.xml favicon.svg favicon.ico /usr/share/nginx/html/
COPY icons/ /usr/share/nginx/html/icons/
COPY pictures/ /usr/share/nginx/html/pictures/
COPY fonts/ /usr/share/nginx/html/fonts/

# Pre-create temp directories
RUN mkdir -p /var/cache/nginx/client_temp \
             /var/cache/nginx/proxy_temp \
             /var/cache/nginx/fastcgi_temp \
             /var/cache/nginx/uwsgi_temp \
             /var/cache/nginx/scgi_temp && \
    chown -R nginx:nginx /var/cache/nginx && \
    chown -R nginx:nginx /usr/share/nginx/html && \
    chmod -R 755 /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -qO- http://localhost/ || exit 1
