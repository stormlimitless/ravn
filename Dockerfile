FROM node:22-alpine AS deps
RUN apk add --no-cache openssl
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

FROM node:22-alpine AS build
RUN apk add --no-cache openssl
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate && npm run build

FROM node:22-alpine AS runtime
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY --from=build /app/prisma ./cli/prisma
COPY --from=build /app/src ./cli/src
COPY --from=build /app/tsconfig.json ./cli/tsconfig.json
COPY --from=build /app/node_modules ./cli/node_modules

# The standalone output only traces what the web bundle needs. Node's ESM
# resolver ignores NODE_PATH, so the worker and prisma CLI run from ./cli,
# which has its own full, normally-named node_modules.
EXPOSE 3000
CMD ["sh", "-c", "cd cli && node node_modules/prisma/build/index.js migrate deploy --schema prisma/schema.prisma && cd .. && node server.js"]
