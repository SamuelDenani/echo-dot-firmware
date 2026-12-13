# The hub and the app it serves. Built from the repository root (see hub/compose.yml):
#   docker build -f hub/Dockerfile .

FROM node:24-slim AS build
# The compiler .mise.toml pins: the app runs the core as WebAssembly, and hub/config.test.ts keeps
# this line and that file in step.
ARG ZIG_VERSION=0.17.1
ARG TARGETARCH
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl make xz-utils \
 && rm -rf /var/lib/apt/lists/*
RUN arch=$([ "$TARGETARCH" = arm64 ] && echo aarch64 || echo x86_64) \
 && curl -fsSL "https://ziglang.org/download/${ZIG_VERSION}/zig-${arch}-linux-${ZIG_VERSION}.tar.xz" | tar -xJ -C /opt \
 && ln -s "/opt/zig-${arch}-linux-${ZIG_VERSION}/zig" /usr/local/bin/zig
WORKDIR /aro
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npx vite build

# Node runs the TypeScript as it is: the image carries the hub, the few modules it shares with the
# page, the two firmware headers it reads its vocabulary from, and the built app.
FROM node:24-slim
WORKDIR /aro
COPY --from=build /aro/dist dist
COPY hub/hub.ts hub/config.ts hub/main.ts hub/router.ts hub/
COPY src/contract.ts src/intent.ts src/sources.ts src/vocabulary.ts src/
COPY core/aro.h core/
COPY firmware/main/commands.h firmware/main/
USER node
ENV PORT=8787
EXPOSE 8787
CMD ["node", "hub/main.ts"]
