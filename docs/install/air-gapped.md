# Air-gapped and private CA

## Private certificate authority

If your GitLab, AI provider or identity provider uses certificates from an internal CA, give Node the CA bundle:

```yaml
services:
  app:
    environment:
      NODE_EXTRA_CA_CERTS: /certs/company-ca.pem
    volumes:
      - ./company-ca.pem:/certs/company-ca.pem:ro
```

With Helm, mount the bundle (for example from a ConfigMap) and add `NODE_EXTRA_CA_CERTS` under `env`. Don't turn off TLS verification instead.

## No internet access

mergewise itself needs no internet access. It talks to:

- your GitLab;
- your AI provider (an in-network LiteLLM, vLLM or Ollama works);
- your identity provider, if you use SSO.

What needs outside access, and how to avoid it:

| Feature            | Needs            | Offline alternative                                                                                                                                                 |
| ------------------ | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pulling the image  | `ghcr.io`        | Mirror the image into your registry (`docker pull`, `docker save`, `docker load`, or `skopeo copy`).                                                                |
| Skill pack presets | `github.com`     | Mirror the repositories to your GitLab and install them by git URL.                                                                                                 |
| Code plugins       | the npm registry | Point npm at your registry mirror with an `.npmrc` in the image (`registry=https://npm.example.com/`), or install a tarball by `file:` path inside the data volume. |
