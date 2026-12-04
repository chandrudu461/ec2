#!/bin/sh
set -eu
model_dir=${1:-${MODEL_DIR:-.models}}
mkdir -p "$model_dir"
base=https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0
for model in kokoro-v1.0.onnx voices-v1.0.bin; do
  case "$model" in
    kokoro*) checksum=7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5 ;;
    voices*) checksum=bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d ;;
  esac
  destination="$model_dir/$model"
  if [ -f "$destination" ] && printf '%s  %s\n' "$checksum" "$destination" | shasum -a 256 -c --status; then
    continue
  fi
  part=$(mktemp "$model_dir/.model.XXXXXX")
  trap 'rm -f "$part"' EXIT HUP INT TERM
  curl --fail --location --retry 3 --silent --show-error "$base/$model" -o "$part"
  printf '%s  %s\n' "$checksum" "$part" | shasum -a 256 -c --status
  mv "$part" "$destination"
  trap - EXIT HUP INT TERM
done
