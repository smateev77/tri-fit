#!/bin/zsh
# Installs the slow accuracy check: Python packages (about 800 MB) and Meta's Sapiens2 models: joints (850 MB) and, for the front view, outlines (810 MB). Apple-silicon Macs only.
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
# Outlines for the front view. The published settings file uses other names than mlx-vlm 0.8.6 reads, so it is written from the joint model's.
G=sapiens2-seg-0.4b; REV2=6f68237873d7e7341980ff68b4101d1ba7e20385; SUM2=b387d5de2fb0e4bec87671956ba4836de1c91f02cd2aea0118c2fa149c1e0948; mkdir -p $G
for f in preprocessor_config.json model.safetensors.index.json model.safetensors; do
  [[ -s $G/$f ]] || { curl -fL --progress-bar -o "$G/$f.part" "https://huggingface.co/mlx-community/sapiens2-seg-0.4b-bf16/resolve/$REV2/$f"; mv "$G/$f.part" "$G/$f"; }
done
echo "$SUM2  $G/model.safetensors" | shasum -a 256 -c - || { rm $G/model.safetensors; echo "The download was damaged. Run this again."; exit 1; }
env/bin/python - <<'PY'
import json
c = json.load(open('sapiens2-0.4b/config.json')); h = c['head_config']; [h.pop(k, None) for k in ('id2label', 'label2id')]
h.update(conv_out_channels=[64, 64], conv_kernel_sizes=[1, 1], upsample_out_channels=[512, 256, 128, 64], upsample_kernel_sizes=[4, 4, 4, 4], use_pixel_shuffle=False)
c.update(architectures=['Sapiens2ForSemanticSegmentation'], id2label={str(i): f'part {i}' for i in range(29)}); c.pop('label2id', None); json.dump(c, open('sapiens2-seg-0.4b/config.json', 'w'))
PY
echo "Ready. Start Tri Fit with mac/Tri Fit.command"
