FROM ubuntu:24.04
ARG WARP_VERSION=2026.9.3927.0
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    ca-certificates curl gpg dbus iproute2 python3 util-linux \
 && curl -fsSL https://pkg.cloudflareclient.com/pubkey.gpg -o /tmp/warp.gpg \
 && gpg --dearmor -o /usr/share/keyrings/warp.gpg /tmp/warp.gpg \
 && echo "deb [signed-by=/usr/share/keyrings/warp.gpg] https://pkg.cloudflareclient.com/ noble main" >/etc/apt/sources.list.d/warp.list \
 && apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends "cloudflare-mesh=$WARP_VERSION" \
 && warp-cli --version && rm -rf /var/lib/apt/lists/*
