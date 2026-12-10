# Maven-skin — AGENTS.md

Agent-agnostic guidance for working in the **maven-skin** project. This file is the standalone
guidance for this project; it does not assume any relationship to other projects.

## Role

A custom **Maven site skin** that styles Maven documentation sites. It is a **resource-only**
artifact: Velocity templates, CSS, JavaScript, images, and its own AsciiDoc documentation.

There are no Java sources, no JUnit tests, and no `module-info.java` in this repository. The
packaged JAR is consumed by the Maven Site Plugin; it is never a runtime dependency of a library.

## Build

- `mvn clean install` — build and install the skin JAR locally.
- `mvn clean install site site:stage` — build, install, generate the documentation site, and
  stage it under `target/staging/`.
- `mvn site` — generate the site only. This resolves the skin version from the local repository,
  so run `mvn install` first if the current SNAPSHOT is not installed yet.
- The build currently uses Java 25. Set `JAVA_HOME` when the default JDK differs.

## Testing

There is no unit-test suite. Validate changes by building the site and checking the generated
output:

- Run `mvn -B -ntp clean install site site:stage`.
- Inspect `target/staging/` for the affected pages and assets.
- Browser-check interactive behavior: theme toggle, sidebar TOC, search, copy buttons, diagrams,
  and the analytics consent banner.
- Confirm that new or changed templates remain valid Velocity and that generated HTML has no
  empty `lang`, broken anchors, or unresolved `$relativePath` references.

## Code style

- Velocity templates live in `src/main/resources/META-INF/maven/`; keep 4-space indentation.
- Escape dynamic XML/HTML values with `$esc.xml(...)`.
- CSS and JavaScript are vanilla; do not add a framework for a small enhancement.
- Reuse the shared design tokens in `src/main/resources/css/tokens.css`.
- Documentation lives in `src/site/asciidoc/`; update the canonical page rather than adding
  orphaned root files.
- Keep `.github/workflows/pages.yml` and the GitHub Pages guide aligned when changing the
  deployment flow.

## Notes

- Changes here affect the look of `mvn site` output for every consumer project.
- The TOC reference is `src/site/asciidoc/toc.adoc`; the live example is
  `src/site/resources/toc-example.html`.
- Keep the README version pin and the site examples on the current published release unless the
  text explicitly describes a SNAPSHOT-only feature.
