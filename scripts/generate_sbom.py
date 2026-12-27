"""Write a dependency inventory from lockfiles. Does not contact package registries."""
from __future__ import annotations

import json
import re
from importlib import metadata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REQUIREMENT_NAME = re.compile(r"^[A-Za-z0-9_.-]+")


def python_license(name: str) -> str:
    candidates = [name, name.replace("_", "-"), name.replace("-", "_")]
    for candidate in candidates:
        try:
            meta = metadata.metadata(candidate)
        except metadata.PackageNotFoundError:
            continue
        license_name = meta.get("License") or meta.get("License-Expression")
        if license_name and license_name.strip() and license_name.strip().upper() != "UNKNOWN":
            return license_name.strip()
        classifiers = [item.split("::")[-1].strip() for item in meta.get_all("Classifier") or [] if item.startswith("License ::")]
        if classifiers:
            return classifiers[-1]
    return "UNKNOWN"


def requirement_name(line: str) -> str:
    match = REQUIREMENT_NAME.match(line)
    return match.group(0) if match else line


def python_lock(path: Path):
    items = []
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        if "==" in line:
            name, version = line.split("==", 1)
        else:
            name, version = requirement_name(line), "unpinned"
        items.append({
            "name": name,
            "version": version,
            "license": python_license(name),
            "ecosystem": "pypi",
        })
    return items


def npm_license(package_name: str, declared: str | None) -> str:
    if declared:
        return declared
    package_json = ROOT / "node_modules" / package_name / "package.json"
    if package_json.exists():
        payload = json.loads(package_json.read_text(encoding="utf-8"))
        license_name = payload.get("license")
        if isinstance(license_name, str) and license_name:
            return license_name
        if isinstance(license_name, dict) and license_name.get("type"):
            return str(license_name["type"])
    return "UNKNOWN"


def npm_lock(path: Path):
    payload = json.loads(path.read_text(encoding="utf-8"))
    items = []
    for name, meta in (payload.get("packages") or {}).items():
        if not name or name == "":
            continue
        package_name = name.replace("node_modules/", "")
        items.append({
            "name": package_name,
            "version": meta.get("version") or "",
            "license": npm_license(package_name, meta.get("license")),
            "ecosystem": "npm",
        })
    return items


def main():
    inventory = {
        "backend": python_lock(ROOT / "backend" / "requirements.lock"),
        "gateway": python_lock(ROOT / "gateway" / "requirements.txt") if (ROOT / "gateway" / "requirements.txt").exists() else [],
        "frontend": npm_lock(ROOT / "package-lock.json"),
    }
    out = ROOT / "docs" / "SENTINEL_SBOM.json"
    out.write_text(json.dumps(inventory, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
