# Yalnız çalıştırma imajı. İstemci önceden derlenir (deploy/deploy.ts); sunucuda derleme yapılmaz.
FROM node:26-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --chown=root:root . .
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=4s --start-period=20s --retries=3 CMD wget -qO /dev/null http://127.0.0.1:8787/api/health || exit 1
CMD ["node", "--max-old-space-size=320", "server/main.ts"]
