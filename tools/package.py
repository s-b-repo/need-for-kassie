"""Create a local Linux desktop archive, without changing earlier builds or bundling source extracts."""
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile
import argparse

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("destination", type=Path)
args = parser.parse_args()
base = Path("Need for Kassie - Gauteng")
members = ["run.sh", "run.bat", "Need-for-Kassie.desktop", "Play.sh", "launch.mjs", "open.mjs", "play.mjs", "peer.mjs",
           "online.mjs", "net", "package.json", "package-lock.json",
           "README.md", "GUIDE.md", "CHANGELOG.md", "PLAN.md", "MAP.md", "NETWORK.md", "NOTICE.md", "STORY.md", "ADVERTISING.md", "public", "tools", "tests", "node_modules/ws",
           "Screenshots", "desktop/main.cjs", "desktop/icon.png", "desktop/package.json",
           "desktop/package-lock.json", "desktop/node_modules/electron/dist",
           # Licences, download addresses and hashes of the map sources. The downloads themselves stay out.
           "data/dem-copernicus-glo30/License-COPDEM-30.pdf", "data/dem-copernicus-glo30/SHA256SUMS",
           "data/dem-copernicus-glo30/urls.txt", "data/footprints-microsoft/CDLA-Permissive-2.0.txt",
           "data/footprints-microsoft/SHA256SUMS", "data/footprints-microsoft/SOURCE-LICENSE.txt",
           "data/footprints-microsoft/SOURCE-README.md", "data/footprints-microsoft/urls.txt",
           "data/heights-google-open-buildings/CC-BY-4.0.txt", "data/heights-google-open-buildings/ODbL-1.0.txt",
           "data/heights-google-open-buildings/SOURCE-LICENSE.txt", "data/heights-google-open-buildings/SHA256SUMS",
           "data/heights-google-open-buildings/urls.txt", "data/heights-google-open-buildings/extracts.json",
           "data/ground-sentinel2/Sentinel_Data_Legal_Notice.pdf", "data/ground-sentinel2/LICENCE.txt",
           "data/ground-sentinel2/SHA256SUMS", "data/ground-sentinel2/urls.txt"]
# ground.py removes PARTIAL.txt once every raw file is complete, so it may legitimately be absent.
optional = {"data/ground-sentinel2/PARTIAL.txt"}
with ZipFile(args.destination, "x", ZIP_DEFLATED, compresslevel=5, strict_timestamps=False) as bundle:
    for member in members:
        path = root / member
        if member in optional and not path.exists():
            continue
        assert path.exists(), member
        files = sorted(path.rglob("*")) if path.is_dir() else [path]
        for item in files:
            if not item.is_file() or "__pycache__" in item.parts or item.name.startswith("."):
                continue
            if item.is_symlink():
                raise ValueError(item)
            bundle.write(item, base / item.relative_to(root))
print(args.destination, args.destination.stat().st_size, "bytes")
