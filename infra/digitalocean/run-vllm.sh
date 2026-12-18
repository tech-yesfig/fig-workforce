#!/bin/sh
# Starts vLLM in Docker, listening on the Droplet's private (VPC) address only.
# Settings come from /etc/vllm/env; the API key from /etc/vllm/key.env (VLLM_API_KEY=..., mode 600),
# passed as an environment file so it never appears on a command line or in `ps`.
set -eu
. /etc/vllm/env

PRIVATE_IP=$(curl -fsS http://169.254.169.254/metadata/v1/interfaces/private/0/ipv4/address)
if [ -z "$PRIVATE_IP" ]; then
  echo "run-vllm: no private IP from metadata; refusing to bind publicly" >&2
  exit 1
fi

if [ "$GPU_VENDOR" = "amd" ]; then
  GPU_ARGS="--device /dev/kfd --device /dev/dri --group-add video --security-opt seccomp=unconfined"
else
  GPU_ARGS="--gpus all"
fi

REASONING_ARGS=""
if [ -n "$REASONING_PARSER" ]; then
  REASONING_ARGS="--reasoning-parser $REASONING_PARSER"
fi

docker rm -f vllm >/dev/null 2>&1 || true
# shellcheck disable=SC2086  # GPU_ARGS, REASONING_ARGS and EXTRA_ARGS are intentionally word-split
exec docker run --name vllm --rm $GPU_ARGS --ipc=host \
  -p "$PRIVATE_IP:8000:8000" \
  --env-file /etc/vllm/key.env \
  -v /mnt/models:/root/.cache/huggingface \
  "$VLLM_IMAGE" \
  --model "$MODEL" --served-model-name "$SERVED_NAME" \
  --max-model-len "$MAX_MODEL_LEN" --gpu-memory-utilization 0.92 \
  --enable-auto-tool-choice --tool-call-parser "$TOOL_PARSER" $REASONING_ARGS \
  $EXTRA_ARGS
