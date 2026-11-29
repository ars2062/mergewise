# Reverse proxy and TLS

Put mergewise behind a proxy that terminates TLS, then set:

- `PUBLIC_URL` to the public address (`https://review.example.com`). Webhook URLs and SSO callback URLs are built from it.
- `TRUST_PROXY=true`, so mergewise reads the client address and `https` from `X-Forwarded-*`. Session cookies are marked `Secure` on https requests.

Webhook bodies can be several megabytes for large merge requests; allow at least 10 MB.

## Caddy

```txt
review.example.com {
  reverse_proxy 127.0.0.1:3000
  request_body {
    max_size 10MB
  }
}
```

Caddy gets and renews the certificate itself.

## nginx

```nginx
server {
  listen 443 ssl;
  server_name review.example.com;
  ssl_certificate     /etc/ssl/review.example.com.crt;
  ssl_certificate_key /etc/ssl/review.example.com.key;

  client_max_body_size 10m;

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 120s;
  }
}
```

## Traefik (Docker labels)

```yaml
services:
  app:
    image: ghcr.io/ars2062/mergewise:latest
    labels:
      - traefik.enable=true
      - traefik.http.routers.mergewise.rule=Host(`review.example.com`)
      - traefik.http.routers.mergewise.entrypoints=websecure
      - traefik.http.routers.mergewise.tls.certresolver=letsencrypt
      - traefik.http.services.mergewise.loadbalancer.server.port=3000
    environment:
      PUBLIC_URL: https://review.example.com
      TRUST_PROXY: 'true'
```

## GitLab and local networks

A self-managed GitLab refuses webhooks to private addresses by default. If mergewise is on your internal network, an admin enables **Admin → Settings → Network → Outbound requests → Allow requests to the local network from webhooks and integrations** (or allow-lists the mergewise host).
