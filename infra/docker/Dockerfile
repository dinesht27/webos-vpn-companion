# Review-only build; provide an immutable Node 24 Debian image digest and exact apt versions.
ARG VPN_NODE_IMAGE
FROM ${VPN_NODE_IMAGE} AS build
WORKDIR /workspace
COPY . .
RUN npm ci --ignore-scripts && npm run build

ARG VPN_NODE_IMAGE
FROM ${VPN_NODE_IMAGE} AS runtime
ARG VPN_WIREGUARD_TOOLS_VERSION
ARG VPN_IPROUTE2_VERSION
ARG VPN_NFTABLES_VERSION
ARG VPN_CURL_VERSION
ARG VPN_IPTABLES_VERSION
RUN test -n "$VPN_WIREGUARD_TOOLS_VERSION" && test -n "$VPN_IPROUTE2_VERSION" && \
    test -n "$VPN_NFTABLES_VERSION" && test -n "$VPN_CURL_VERSION" && test -n "$VPN_IPTABLES_VERSION" && \
    apt-get update && apt-get install -y --no-install-recommends \
      "wireguard-tools=$VPN_WIREGUARD_TOOLS_VERSION" "iproute2=$VPN_IPROUTE2_VERSION" \
      "nftables=$VPN_NFTABLES_VERSION" "curl=$VPN_CURL_VERSION" "iptables=$VPN_IPTABLES_VERSION" && \
    rm -rf /var/lib/apt/lists/*
WORKDIR /workspace
COPY --from=build /workspace/package.json /workspace/package-lock.json ./
COPY --from=build /workspace/node_modules ./node_modules
COPY --from=build /workspace/apps ./apps
COPY --from=build /workspace/packages ./packages
# Runtime UID, command, secret mounts, and capabilities are supplied by reviewed staging config.
