#!/usr/bin/env python3
"""Repair the locked Electron node-gyp CLT probe in the throwaway build only."""
import os
import plistlib
import re
import subprocess
import sys
from pathlib import Path

VERSION = re.compile(r"\d+(?:\.\d+){1,6}\Z")
RECEIPTS = (
    "com.apple.pkg.CLTools_Executables",
    "com.apple.pkg.DeveloperToolsCLILeo",
    "com.apple.pkg.DeveloperToolsCLI",
)


def invoke(*args):
    try:
        result = subprocess.run(args, capture_output=True, check=True, timeout=15,
                                env={**os.environ, "LC_ALL": "C", "LANG": "C"})
        return result.stdout
    except (OSError, subprocess.SubprocessError):
        return b""


def package_version(receipt, run=invoke):
    try:
        version = plistlib.loads(run("/usr/sbin/pkgutil", "--pkg-info-plist", receipt)).get("pkg-version")
    except (ValueError, AttributeError, TypeError, OverflowError):
        return None
    return version if isinstance(version, str) and VERSION.fullmatch(version) else None


def detect_clt(run=invoke):
    for receipt in RECEIPTS:
        value = package_version(receipt, run)
        if value:
            return value, "Apple CLT receipt"
    # Apple can install a current SDK without any of the legacy receipts.
    # Starting with Apple's 26-series, Xcode and the macOS SDK use matching
    # major-year numbering. Do not infer historical Xcode versions this way.
    value = run("/usr/bin/xcrun", "--sdk", "macosx", "--show-sdk-version").decode().strip()
    if VERSION.fullmatch(value) and int(value.split(".")[0]) >= 26:
        return value, "active 26-series-or-newer macOS SDK"
    return None, ""


def patch(source, value):
    if not VERSION.fullmatch(value):
        raise ValueError("Invalid Apple toolchain version")
    start = source.find("def CLTVersion():\n")
    end = source.find("\ndef GetStdoutQuiet(", start)
    # This is the exact vulnerable CLT fallback shipped by our Electron lockfile.
    # Never modify a newer implementation or global toolchain files.
    original = source[start:end]
    if start < 0 or end <= start or 're.search(regex, output).groupdict()["version"]' not in original:
        return source
    return (
        source[:start] + "def CLTVersion():\n"
        + '    """Apple toolchain version verified by Hikari packaging."""\n'
        + f"    return {value!r}\n\n"
        + source[end:]
    )


def main(root):
    gyp = root / "node_modules/@electron/node-gyp/gyp/pylib/gyp/xcode_emulation.py"
    if not gyp.is_file():
        return
    source = gyp.read_text()
    if 're.search(regex, output).groupdict()["version"]' not in source:
        return
    full = invoke("/usr/bin/xcodebuild", "-version").decode(errors="replace")
    if re.search(r"(?m)^Xcode \d+\.\d+", full):
        return  # Complete Xcode already works with GYP's normal probe.
    version, evidence = detect_clt()
    if not version:
        sys.exit("Hikari: Apple CLT is active but its version is unavailable. "
                 "Install/update Command Line Tools in Software Update, or run this build "
                 "with DEVELOPER_DIR pointing to an already installed Xcode.")
    gyp.write_text(patch(source, version))
    print(f"Electron native rebuild: using toolchain version {version} ({evidence}).")


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve())
