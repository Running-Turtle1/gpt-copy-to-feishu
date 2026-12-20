"""Build an unpacked Chrome extension ZIP from an explicit set of files."""
import hashlib
import json
import re
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
NAME = "gpt-copy-to-feishu"


def main():
    manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
    version = manifest["version"]
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ValueError("Expected a numeric major.minor.patch extension version")

    files = {
        "manifest.json", "popup.js", "popup.css", "demo.html", "demo.js",
        "vendor/marked-LICENSE.md", manifest["background"]["service_worker"],
        manifest["action"]["default_popup"], *manifest["icons"].values(),
    }
    for entry in manifest["content_scripts"]:
        files.update(entry["js"])
        files.update(entry.get("css", []))

    payload = {}
    for item in sorted(files):
        path = ROOT / item
        if not path.is_file() or path.is_symlink() or path.resolve().relative_to(ROOT).as_posix() != item:
            raise ValueError(f"Invalid extension file {item!r}")
        payload[f"{NAME}/{item}"] = path.read_bytes()

    target = ROOT / "dist" / f"{NAME}-{version}.zip"
    target.parent.mkdir(exist_ok=True)
    with ZipFile(target, "w") as archive:
        for name, content in payload.items():
            info = ZipInfo(name)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, content, compress_type=ZIP_DEFLATED, compresslevel=9)

    with ZipFile(target) as archive:
        if archive.testzip() or archive.namelist() != list(payload):
            raise RuntimeError("Invalid release archive")
        if any(archive.read(name) != expected for name, expected in payload.items()):
            raise RuntimeError("Release content mismatch")

    print(f"{hashlib.sha256(target.read_bytes()).hexdigest()}  {target.name}")


if __name__ == "__main__":
    main()
