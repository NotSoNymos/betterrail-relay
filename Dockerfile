FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-fund --no-audit && npm cache clean --force
COPY limits.mjs relay.mjs edge.mjs ./
FROM scratch
COPY --from=build /usr/local/bin/node /usr/local/bin/node
COPY --from=build /lib/ld-musl-*.so.1 /lib/
COPY --from=build /usr/lib/libstdc++.so.6* /usr/lib/
COPY --from=build /usr/lib/libgcc_s.so.1 /usr/lib/
COPY --from=build /app /app
WORKDIR /app
ENV PATH=/usr/local/bin
USER 1000:1000
EXPOSE 8080
CMD ["node","relay.mjs"]
