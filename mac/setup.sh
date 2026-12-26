#!/bin/zsh
# Installs the slow accuracy check: Python packages (about 800 MB) and Meta's Sapiens2 pose model (850 MB). Apple-silicon Macs only.
# The model has its own licence with limits on use: https://github.com/facebookresearch/sapiens2/blob/main/LICENSE.md
set -e
H="$HOME/Library/Application Support/TriFit"; REV=75fe231805b62eda0da9561abc6354811e76ed19; SUM=5ae491b2e1aa770ca7d0de9a747483f0ece44a107c7189dee6b487c1e286ee97
[[ $(uname -m) == arm64 ]] || { echo "This needs a Mac with Apple silicon."; exit 1; }
command -v uv >/dev/null || { echo "Install uv first: https://docs.astral.sh/uv/"; exit 1; }
mkdir -p "$H/sapiens2-0.4b"; cd "$H"
[[ -x env/bin/python ]] || uv venv -q --python 3.12 env
uv pip install -q --python env/bin/python mlx==0.33.0 mlx-vlm==0.8.6 pillow==13.0.0 numpy==2.5.5
for f in config.json preprocessor_config.json model.safetensors.index.json model.safetensors; do
  [[ -s sapiens2-0.4b/$f ]] || { curl -fL --progress-bar -o "sapiens2-0.4b/$f.part" "https://huggingface.co/mlx-community/sapiens2-pose-0.4b-bf16/resolve/$REV/$f"; mv "sapiens2-0.4b/$f.part" "sapiens2-0.4b/$f"; }
done
echo "$SUM  sapiens2-0.4b/model.safetensors" | shasum -a 256 -c - || { rm sapiens2-0.4b/model.safetensors; echo "The download was damaged. Run this again."; exit 1; }
echo "Ready. Start Tri Fit with mac/Tri Fit.command"
