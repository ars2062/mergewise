FROM node:22-alpine AS build
RUN npm install -g pnpm@12.5.1
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/server/package.json apps/server/
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY . .
RUN pnpm --filter @mergewise/server build \
  && pnpm --filter @mergewise/server deploy --prod /out

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /out/package.json ./
COPY --from=build /repo/apps/server/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
