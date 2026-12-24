# ADR-0001: Keep the app as one `index.html` with no build step

Status: accepted (December 2026)

## Context
The planner is one HTML file of vanilla JavaScript, served unchanged by GitHub Pages. An architecture review proposed deeper modules (an Event record module with a field table for descriptive fields, a Day box module, an Event store). Splitting the code into separate files, or adding a bundler, came up as a possible way to separate those modules.

## Decision
The app stays one `index.html` with no build step. Modules are clearly marked sections of the file. Each has a small interface, and code outside it uses only that interface. Testing tools (a `package.json`, Playwright tests, a CI workflow) may live in the repository, but the site itself never needs them to run.

## Consequences
- Hosting stays as simple as possible: copy one file anywhere and it works, including offline from disk.
- Module separation depends on discipline and section markers, not on file boundaries, so reviews should check that callers don't reach inside a module.
- Future reviews should not suggest splitting the file or adding a bundler unless one of these changes.
