# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository Overview

purehero.github.io is a **GitHub Pages static site**. The [Pages workflow](.github/workflows/pages.yml) tests and builds on pushes to `develop` and `master` and on pull requests targeting either branch. Only a push to `master` or a manual run on `master` deploys the verified artifact. See [blog/README.md](blog/README.md) for the one-time Pages source setting. Documentation, UI text, and commit messages are in **Korean**.

Top-level areas:

- `blog/` — Markdown tech blog with static HTML output
- `apps/` — standalone, self-contained single-file HTML web tools (`api_tester.html`, `dex_inspector.html`), listed in `apps/index.html`
- `doc/privacy/<android.package>/` — privacy policy pages for the author's Android apps
- `video/<android.package>/` — demo videos for those apps
- `app-ads.txt` — AdMob verification

## Running Locally

Run the same tests and build as CI from the repository root with Python 3.14. Preview the output over HTTP so ES modules work.

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r blog/tools/requirements.txt
.venv/bin/python -m unittest discover -s blog/tools -p 'test_*.py' -v
preview="$(mktemp -d)/pages"
.venv/bin/python blog/tools/pages.py "$preview"
.venv/bin/python -m http.server 8080 --bind 127.0.0.1 --directory "$preview"
```

`blog/preview.html` renders sample posts through all themes **without Firebase** — use it to check template/layout changes before touching real data.

## Blog Architecture (`blog/`)

**Static blog.** The builder renders published Markdown (`posts/*.md`, YAML frontmatter) to `p/<slug>.html` and refreshes the JSON data in `index.html`. Firebase handles comments, Google sign-in and view counts. Code highlighting runs client-side.

Commit the Markdown source and related assets for new articles. `tools/pages.py` builds a fresh site from these sources, ignoring existing generated HTML. Use paths relative to `blog/` for images (`./assets/…`) and other posts (`./p/<slug>.html`). The builder adjusts them on post pages.

Pages/files and how they interlock:

- `tools/build.py` — the generator. Renders `posts/*.md` → `p/<slug>.html`, updates the `#posts-data` JSON island in `index.html`, and regenerates `post.html` (a redirector from old `?id=<firestoreId>` links to new slugs). Ports `common.js`'s excerpt/readingTime/slug/YouTube-embed logic to keep output consistent.
- `firebase-config.js` — `firebaseConfig`, `ADMIN_EMAILS`, `SITE`. **`ADMIN_EMAILS` must stay identical to `adminEmails()` in `firestore.rules`** (rules are comments-only now; deployed by pasting into the Firebase console).
- `common.js` — theme system (`THEMES`, `themeDef`, localStorage), shared header/footer, `highlightWithin`, and the **comments-only** Firebase handles (auth + `posts/<slug>/comments`). No longer imports `marked`/`DOMPurify` or reads the `posts` collection.
- `post.js` — client logic for `p/<slug>.html`: highlight, code-copy, TOC (from build-assigned heading ids), reading progress, live scores, comments. Does not render the body (baked).
- `templates.js` — home hero/card/list HTML per active theme's layout; `hrefOf` links to `./p/<slug>.html`.
- `style.css` — per-theme palettes in `:root[data-theme="…"]`; layout driven by `data-grid`/`data-hero`/`data-header`/`.layout[data-sidebar]`, decoupled from theme ids.

Pages under `p/` are one directory deep, so `common.js`/`post.js` resolve links via `document.body.dataset.basedir` (`"../"` on post pages, default `"./"`).

### Theme system

A "theme" is a full template, not just colors: each `THEMES` entry in `common.js` carries a `layout` object (`header`, `hero`, `grid`, `sidebar`, `container`) that restructures the home page. To add a theme: add a `THEMES` entry (set `dark: true` for dark themes — code highlighting switches automatically) and, if needed, a palette block in `style.css`. Verify with `preview.html`.

### Publishing posts

The `/tech-post` slash command (`.claude/commands/tech-post.md`) covers research, Korean how-to Markdown, SVG cover generation, previewing the artifact and preparing source files for a commit.

### Migrating legacy Firestore posts

`tools/MIGRATION.md` + `tools/import_posts.py` do a one-time export (browser console snippet) → `posts/*.md` conversion, downloading Storage/data-URI images into `assets/`. Old `post.html?id=…` links keep working via the redirector (frontmatter `firestoreId` → slug map baked by `build.py`).
