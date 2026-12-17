#!/usr/bin/env bash
set -euo pipefail
chart=deploy/helm/mergewise
base=(--set existingSecret=ci --set ingress.enabled=true)
enabled=(--set embeddings.enabled=true --set embeddings.url=http://ollama:11434/v1/embeddings --set embeddings.model=nomic-embed-text)
helm lint "$chart" "${base[@]}"
plain=$(helm template ci "$chart" "${base[@]}")
if grep -q EMBEDDING_ <<<"$plain"; then exit 1; fi
local_model=$(helm template ci "$chart" "${base[@]}" "${enabled[@]}")
grep -q 'nomic-embed-text' <<<"$local_model"
grep -q 'http://ollama:11434/v1/embeddings' <<<"$local_model"
if grep -q EMBEDDING_API_KEY <<<"$local_model"; then exit 1; fi
enabled+=(--set embeddings.existingSecret=provider-token --set embeddings.secretKey=token)
helm lint "$chart" "${base[@]}" "${enabled[@]}"
remote=$(helm template ci "$chart" "${base[@]}" "${enabled[@]}")
grep -q 'name: "provider-token"' <<<"$remote"
grep -q 'key: "token"' <<<"$remote"
if helm template ci "$chart" "${base[@]}" --set embeddings.enabled=true >/dev/null 2>&1; then exit 1; fi
