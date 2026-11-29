# Kubernetes (Helm)

The chart lives in `deploy/helm/mergewise` and is published as an OCI artifact on GitHub's registry. It runs mergewise as a Deployment with a Service, an optional Ingress and a volume for code plugins. **It doesn't install Postgres**: use your managed database or an operator such as CloudNativePG.

## Install

```sh
kubectl create namespace mergewise
kubectl -n mergewise create secret generic mergewise \
  --from-literal=DATABASE_URL='postgres://mergewise:…@postgres:5432/mergewise' \
  --from-literal=SECRET_KEY="$(openssl rand -base64 32)"

helm install mergewise oci://ghcr.io/ars2062/charts/mergewise \
  --namespace mergewise \
  --set existingSecret=mergewise \
  --set publicUrl=https://review.example.com \
  --set ingress.enabled=true \
  --set ingress.host=review.example.com
```

## Values

| Value                                              | Default                     | Meaning                                                                                                          |
| -------------------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `image.repository`                                 | `ghcr.io/ars2062/mergewise` | Image to run                                                                                                     |
| `image.tag`                                        | chart `appVersion`          | Pin a version                                                                                                    |
| `existingSecret`                                   | `""`                        | Secret with `DATABASE_URL` and `SECRET_KEY`. If empty, the chart creates one from `databaseUrl` and `secretKey`. |
| `databaseUrl`, `secretKey`                         | `""`                        | Only when `existingSecret` is empty. Prefer `existingSecret`.                                                    |
| `publicUrl`                                        | `""`                        | `PUBLIC_URL`: the address GitLab and browsers use. Needed for webhooks and SSO callbacks.                        |
| `trustProxy`                                       | `true`                      | Honour `X-Forwarded-*` from the ingress controller                                                               |
| `allowCodePlugins`                                 | `false`                     | `ALLOW_CODE_PLUGINS`                                                                                             |
| `persistence.enabled`                              | `true`                      | Volume for `/app/data` (code plugins)                                                                            |
| `persistence.size`                                 | `1Gi`                       |                                                                                                                  |
| `ingress.enabled`                                  | `false`                     |                                                                                                                  |
| `ingress.className`, `ingress.host`, `ingress.tls` |                             | Standard ingress settings                                                                                        |
| `resources`                                        | requests 250m / 512Mi       |                                                                                                                  |
| `env`                                              | `[]`                        | Extra environment variables, e.g. `NODE_EXTRA_CA_CERTS`                                                          |

## Replicas

Run **one replica**. Job workers, the login rate limit and the "fail jobs interrupted by a restart" cleanup assume a single process. The Deployment uses the `Recreate` strategy for the same reason.

## Upgrading

```sh
helm upgrade mergewise oci://ghcr.io/ars2062/charts/mergewise --namespace mergewise --reuse-values --version <new>
```

Migrations run when the new pod starts. See [Upgrades and backups](/install/upgrades).
