#!/usr/bin/env python3
"""Validate a staged Maven site before GitHub Pages deployment.

Checks canonical links and report enhancement markers on generated reports,
absolute canonical links on skin-rendered pages, curated sitemaps (no Ahrefs
verification file, no generated project-info pages, no off-host URLs) and
internal links in project-reports.html.

Usage: python3 validate-site.py <staging-dir> <site-url>
"""

import os
import re
import sys
from pathlib import Path, PurePosixPath
from urllib.parse import urlsplit

REPORT_DIRS = {"apidocs", "testapidocs", "jacoco", "pitest"}
# Auto-generated Maven project-info pages and root Surefire report are reachable
# from project-reports.html but should not be promoted in search sitemaps.
GENERATED_SITEMAP_PAGES = {
    "ci-management.html",
    "dependency-convergence.html",
    "dependency-info.html",
    "dependency-management.html",
    "dependencies.html",
    "distribution-management.html",
    "issue-management.html",
    "licenses.html",
    "mailing-lists.html",
    "modules.html",
    "plugin-management.html",
    "plugins.html",
    "project-info.html",
    "scm.html",
    "sitemap.html",
    "summary.html",
    "surefire.html",
    "team.html",
}
MARKER = 'data-verron-reports="enhanced"'
CANONICAL_TAG = re.compile(r"<link[^>]*\brel\s*=\s*[\"']?canonical[\"']?[^>]*>", re.I)
HREF_ATTR = re.compile(r"\bhref\s*=\s*[\"']([^\"']*)[\"']", re.I)
ANCHOR = re.compile(r"<a\b[^>]*>", re.I)
SITEMAP_URL_BLOCK = re.compile(r"<url>\s*<loc>([^<]+)</loc>.*?</url>\s*", re.S | re.I)
LOC = re.compile(r"<loc>\s*([^<\s]+)\s*</loc>", re.I)
RELATIVE_LICENSE = re.compile(r'\bhref\s*=\s*"LICENSE"', re.I)
INDEX_REDIRECT = "javadoc/IndexRedirectWriter"


def find_report_dirs(staging: Path):
    result = []
    for root, dirs, _ in os.walk(staging):
        for name in list(dirs):
            if name in REPORT_DIRS:
                result.append(Path(root) / name)
                dirs.remove(name)
    return sorted(result)


def is_report_page(page: Path, staging: Path) -> bool:
    try:
        return any(parent.name in REPORT_DIRS for parent in page.relative_to(staging).parents)
    except ValueError:
        return False


def canonical_href(html: str):
    for tag in CANONICAL_TAG.findall(html):
        match = HREF_ATTR.search(tag)
        if match:
            return match.group(1).strip()
    return None


def validate(staging: Path, site_url: str):
    errors = []
    site_url = site_url.rstrip("/")
    origin = site_url + "/"

    for sitemap in sorted(staging.glob("sitemap*.xml")):
        raw = sitemap.read_text(encoding="utf-8")
        removed = []

        def curate(match):
            loc = match.group(1).strip()
            path = PurePosixPath(urlsplit(loc).path)
            name = path.name.lower()
            excluded = (
                name.startswith("ahrefs_")
                or name in GENERATED_SITEMAP_PAGES
                or any(part in REPORT_DIRS for part in path.parts)
            )
            if excluded:
                removed.append(path.as_posix())
                return ""
            return match.group(0)

        cleaned = SITEMAP_URL_BLOCK.sub(curate, raw)
        if cleaned != raw:
            sitemap.write_text(cleaned, encoding="utf-8")
            print(f"Curated {len(removed)} URL(s) from {sitemap.relative_to(staging)}")
        for loc in LOC.findall(cleaned):
            if "ahrefs_" in loc:
                errors.append(f"{sitemap.relative_to(staging)} still lists verification URL {loc}")
            if not loc.startswith(origin):
                errors.append(f"{sitemap.relative_to(staging)} lists off-host URL {loc}")

    report_pages = 0
    enhanced_pages = 0
    skin_pages = 0
    report_dirs = find_report_dirs(staging)
    for report_dir in report_dirs:
        for page in sorted(report_dir.rglob("*.html")):
            rel = page.relative_to(staging).as_posix()
            html = page.read_text(encoding="utf-8", errors="replace")
            report_pages += 1
            canonical = canonical_href(html)
            if not canonical:
                errors.append(f"Missing canonical on report page {rel}")
            elif canonical.startswith("http"):
                if not canonical.startswith(origin):
                    errors.append(f"Unexpected canonical host on {rel}: {canonical}")
            else:
                if not (page.name == "index.html" and INDEX_REDIRECT in html):
                    errors.append(f"Relative canonical on {rel}: {canonical}")
            has_marker = MARKER in html
            if has_marker:
                enhanced_pages += 1
            elif not (page.name == "index.html" and INDEX_REDIRECT in html):
                errors.append(f"Missing enhancement marker on report page {rel}")

    if enhanced_pages and not (staging / "css" / "report.css").is_file():
        errors.append("Enhanced report pages found but css/report.css is missing")

    repository = os.environ.get("GITHUB_REPOSITORY", "")
    license_url = f"https://github.com/{repository}/blob/main/LICENSE" if repository else None
    license_links_fixed = 0

    for page in sorted(staging.rglob("*.html")):
        html = page.read_text(encoding="utf-8", errors="replace")
        if license_url and RELATIVE_LICENSE.search(html):
            html = RELATIVE_LICENSE.sub(f'href="{license_url}"', html)
            page.write_text(html, encoding="utf-8")
            license_links_fixed += 1
        if is_report_page(page, staging) or page.name.startswith("ahrefs_"):
            continue
        if "Generated by Apache Maven Doxia Site Renderer" not in html:
            # Static demo pages and other raw resources are not rendered by the skin.
            continue
        skin_pages += 1
        canonical = canonical_href(html)
        if not canonical or not canonical.startswith(origin):
            errors.append(f"Missing or non-absolute canonical on {page.relative_to(staging).as_posix()}: {canonical}")

    report_hub_links = 0
    for hub in sorted(staging.rglob("project-reports.html")):
        html = hub.read_text(encoding="utf-8", errors="replace")
        for tag in ANCHOR.findall(html):
            match = HREF_ATTR.search(tag)
            if not match:
                continue
            href = match.group(1).strip()
            if not href or href.startswith(("#", "http:", "https:", "mailto:", "javascript:", "//")):
                continue
            report_hub_links += 1
            target = (hub.parent / href.split("#", 1)[0].split("?", 1)[0]).resolve()
            if not (target.is_file() or (target.is_dir() and (target / "index.html").is_file())):
                errors.append(f"Broken report hub link in {hub.relative_to(staging).as_posix()}: {href}")
            elif ".." in Path(href).parts and not str(target).startswith(str(staging.resolve())):
                errors.append(f"Link escapes staging root in {hub.relative_to(staging).as_posix()}: {href}")

    if not license_url:
        for page in sorted(staging.rglob("*.html")):
            if RELATIVE_LICENSE.search(page.read_text(encoding="utf-8", errors="replace")):
                errors.append(f"Relative LICENSE link in {page.relative_to(staging).as_posix()}")

    print(
        f"Validated {skin_pages} skin pages, {report_pages} report pages "
        f"({enhanced_pages} enhanced, {len(report_dirs)} report dirs), "
        f"{report_hub_links} project-reports links, "
        f"{license_links_fixed} pages with normalized LICENSE links, host {origin}"
    )
    return errors


def main():
    if len(sys.argv) != 3:
        print("Usage: validate-site.py <staging-dir> <site-url>", file=sys.stderr)
        return 2
    staging, site_url = Path(sys.argv[1]), sys.argv[2]
    if not staging.is_dir():
        print(f"Staging directory not found: {staging}", file=sys.stderr)
        return 2
    errors = validate(staging, site_url)
    if errors:
        print(f"FAILED with {len(errors)} error(s):", file=sys.stderr)
        for error in errors:
            print(f"  - {error}", file=sys.stderr)
        return 1
    print("Site validation passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
