#!/usr/bin/env python3
from pathlib import Path
import re
import shutil

VERSION = "2026-12-13-pwa-v5"
SITE = Path("site")
INDEX = SITE / "index.html"
MANIFEST_SOURCE = Path("site.webmanifest")
MANIFEST_DEST = SITE / "site.webmanifest"
SW = SITE / "hs-offline-lite-sw.js"

for path in (INDEX, MANIFEST_SOURCE, SW):
    if not path.is_file():
        raise SystemExit(f"Missing required PWA build input: {path}")

shutil.copy2(MANIFEST_SOURCE, MANIFEST_DEST)
shutil.copytree(Path("app-icons"), SITE / "app-icons", dirs_exist_ok=True)
shutil.copy2(Path("app-icons/hs-v2.ico"), SITE / "favicon.ico")

html = INDEX.read_text(encoding="utf-8")
start = "<!-- huntsmart-pwa-shell:start -->"
end = "<!-- huntsmart-pwa-shell:end -->"
html = re.sub(re.escape(start) + r".*?" + re.escape(end) + r"\s*", "", html, flags=re.S)

block = f'''{start}
<meta name="huntsmart-pwa-shell" content="{VERSION}">
<meta name="theme-color" content="#0b0f0d">
<meta name="application-name" content="HuntSmart Canada">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="HuntSmart">
<link rel="manifest" href="/site.webmanifest">
<link rel="icon" type="image/x-icon" href="/app-icons/hs-v2.ico">
<link rel="icon" type="image/png" sizes="16x16" href="/app-icons/hs-v2-16.png">
<link rel="icon" type="image/png" sizes="32x32" href="/app-icons/hs-v2-32.png">
<link rel="icon" type="image/png" sizes="48x48" href="/app-icons/hs-v2-48.png">
<link rel="apple-touch-icon" sizes="180x180" href="/app-icons/huntsmart-v1-180.png">
{end}'''

if "</head>" not in html:
    raise SystemExit("Cannot inject PWA metadata: </head> not found")
html = html.replace("</head>", block + "\n</head>", 1)
INDEX.write_text(html, encoding="utf-8")

print(f"HuntSmart PWA shell {VERSION} injected")
