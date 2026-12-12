#!/usr/bin/env bash
# Builds the firmware in the official ESP-IDF container, so Docker is all a machine needs, and leaves in
# firmware/dist/ one image to flash at offset 0 plus the ESP Web Tools manifest that points at it.
set -euo pipefail

# The newest stable ESP-IDF 5.x. esp-sr 2.6.2, pinned in main/idf_component.yml, asks for idf >= 5.0.
IDF_IMAGE=espressif/idf:v5.5.6

repo=$(cd "$(dirname "$0")/.." && pwd)
firmware=$repo/firmware
version=$(tr -d '[:space:]' <"$firmware/version.txt")

# The whole repository is mounted, because the core is compiled from ../core. The build runs as the
# calling user so nothing in the checkout ends up owned by root; the tmpfs is the one directory the
# component manager insists on creating under the image's root-owned /opt/esp.
docker run --rm -v "$repo:/aro" -w /aro/firmware -u "$(id -u):$(id -g)" -e HOME=/tmp \
  --tmpfs /opt/esp/root_managed_components "$IDF_IMAGE" \
  idf.py build merge-bin -o aro-esp32s3.bin

mkdir -p "$firmware/dist"
cp "$firmware/build/aro-esp32s3.bin" "$firmware/dist/"
cat >"$firmware/dist/manifest.json" <<EOF
{
  "name": "Aro",
  "version": "$version",
  "new_install_prompt_erase": true,
  "builds": [{ "chipFamily": "ESP32-S3", "parts": [{ "path": "aro-esp32s3.bin", "offset": 0 }] }]
}
EOF
echo "firmware/dist: aro-esp32s3.bin and manifest.json, version $version"
