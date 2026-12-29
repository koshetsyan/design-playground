# Serves the playground over the folder at /entries: the example, or the folder mounted over it.
# It holds no browser, so the commands that draw run on the host.
FROM node:26-alpine

# The version that `packageManager` of package.json names, which Docker cannot read from there.
RUN npm install -g --allow-scripts=pnpm pnpm@12.30.1 && rm -rf /root/.npm

WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --prod --frozen-lockfile

COPY kit kit
COPY examples/basic /entries

USER node
EXPOSE 4400
CMD ["node", "kit/cli.mjs", "serve", "/entries", "--host=0.0.0.0"]
