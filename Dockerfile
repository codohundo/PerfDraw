# PerfDraw — fully static Vue app (DesignDoc Technical Notes: testable from
# plain static files, relative paths only). Two stages: Node builds, nginx
# serves. No runtime configuration — the app keeps everything in the
# browser's localStorage and shares data via file export/import.
#
#   docker build -t perfdraw .
#   docker run -d --name perfdraw -p 8080:80 perfdraw

FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80