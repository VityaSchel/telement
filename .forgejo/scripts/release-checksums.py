#!/usr/bin/env python3
# Copyright 2026 Viktor Shchelochkov
# SPDX-License-Identifier: AGPL-3.0-only OR GPL-3.0-only
"""Prints the PGP-signed checksums in the text of a published Telement release, as Forgejo's API gives it.

Usage: release-checksums.py <API URL of the release>

Exits with 1 when the release is a draft or a prerelease, or its text has no signed checksums.
"""

import json
import re
import sys
import urllib.request

with urllib.request.urlopen(sys.argv[1], timeout=30) as response:
    release = json.load(response)
if release.get("draft") or release.get("prerelease"):
    sys.exit(f"{release.get('tag_name')} is a draft or a prerelease")
signed = re.search(
    r"-----BEGIN PGP SIGNED MESSAGE-----\n.*?\n-----END PGP SIGNATURE-----\n",
    release.get("body", "").replace("\r\n", "\n"),
    re.S,
)
if not signed:
    sys.exit(f"{release.get('tag_name')} has no signed checksums in its text")
sys.stdout.write(signed.group(0))
