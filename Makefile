# PerfDraw container helpers. The app is fully static, so "deploy" just
# means building the image and serving it with nginx (see Dockerfile).

IMAGE := perfdraw
NAME  := perfdraw
PORT  := 5173

.PHONY: build run stop

## Build the image (npm ci + vite build inside node, served by nginx).
build:
	docker build -t $(IMAGE) .

## Rebuild and (re)start the container on http://localhost:$(PORT).
run: build
	-docker rm -f $(NAME)
	docker run -d --name $(NAME) -p $(PORT):80 $(IMAGE)

## Stop and remove the container (image stays).
stop:
	-docker rm -f $(NAME)