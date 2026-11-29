# Bare metal or VM

Run mergewise directly with Node.js and systemd, without containers.

## Requirements

- Node.js 24.7 or newer
- pnpm 12 (`npm install -g pnpm`)
- PostgreSQL 15 or newer
- `git` (for skill packs) and `npm` (for code plugins, if enabled)

## Build

```sh
sudo useradd --system --create-home --home-dir /opt/mergewise mergewise
sudo -u mergewise git clone https://github.com/ars2062/mergewise.git /opt/mergewise/src
cd /opt/mergewise/src
sudo -u mergewise git checkout v0.1.0
sudo -u mergewise pnpm install --frozen-lockfile
sudo -u mergewise pnpm build
```

The server is in `apps/server/dist`; it serves the built web app when `apps/server/public` exists, so link it:

```sh
sudo -u mergewise ln -sfn /opt/mergewise/src/apps/web/dist /opt/mergewise/src/apps/server/public
```

## Configure

Create the database and an environment file readable only by the service user:

```sh
sudo -u postgres createuser mergewise --pwprompt
sudo -u postgres createdb mergewise --owner mergewise

sudo install -o mergewise -m 600 /dev/null /etc/mergewise.env
sudo tee /etc/mergewise.env >/dev/null <<EOF
NODE_ENV=production
DATABASE_URL=postgres://mergewise:…@localhost:5432/mergewise
SECRET_KEY=$(openssl rand -base64 32)
PUBLIC_URL=https://review.example.com
TRUST_PROXY=true
HOST=127.0.0.1
PLUGINS_DIR=/opt/mergewise/data/plugins
EOF
```

## Run with systemd

The repository ships `deploy/systemd/mergewise.service`:

```sh
sudo cp deploy/systemd/mergewise.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now mergewise
journalctl -u mergewise -f
```

It listens on `127.0.0.1:3000`; put a [reverse proxy](/install/reverse-proxy) in front for TLS.

## Updating

```sh
cd /opt/mergewise/src
sudo -u mergewise git fetch --tags && sudo -u mergewise git checkout v0.2.0
sudo -u mergewise pnpm install --frozen-lockfile && sudo -u mergewise pnpm build
sudo systemctl restart mergewise
```
