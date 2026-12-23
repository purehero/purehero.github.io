# -*- coding: utf-8 -*-
"""
build.py — 정적 블로그 빌드 스크립트

posts/*.md (YAML frontmatter + Markdown 본문) 를 읽어
  · p/<slug>.html      글 하나마다 본문이 baked-in 된 정적 페이지
  · index.html         목록 데이터(JSON 아일랜드) 갱신
  · post.html          예전 ?id=<firestoreId> 링크를 새 slug 로 넘기는 리다이렉터
를 생성한다.

렌더 규칙은 blog/common.js 의 클라이언트 유틸(excerpt/readingTime/slugify/
youtube 임베드)과 동작이 일치하도록 파이썬으로 포팅했다.

    python3 blog/tools/build.py     # 기존 로컬 HTML 갱신
    python3 blog/tools/pages.py DIR # 별도 디렉터리에 전체 사이트 빌드 및 검사

의존성: markdown-it-py, pyyaml  (표준 pip 패키지)
"""
import html
import json
import re
import sys
from datetime import date as _date
from pathlib import Path

import yaml
from markdown_it import MarkdownIt

# Windows 콘솔(cp949)에서도 이모지/✓ 출력이 깨지지 않도록
try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

# ---- 경로 -------------------------------------------------------------------
BLOG = Path(__file__).resolve().parent.parent          # …/blog

# ---- Markdown 렌더러 --------------------------------------------------------
# html=True: 소스는 레포에 커밋된 신뢰된 저자 콘텐츠이므로 원시 HTML 허용
# (본문에 <div class="livescores"> 같은 위젯을 직접 넣을 수 있게 한다)
md = MarkdownIt("commonmark", {"html": True, "breaks": False, "linkify": False})
md.enable(["table", "strikethrough"])

# ---- common.js 포팅 유틸 ----------------------------------------------------
def excerpt_from(markdown: str, length: int = 140) -> str:
    text = markdown or ""
    text = re.sub(r"```[\s\S]*?```", " ", text)          # 코드 블록 제거
    text = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", text)     # 이미지 제거
    text = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", text)  # 링크 → 텍스트
    text = re.sub(r"[#>*_`~-]", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text[:length].strip() + "…" if len(text) > length else text


def reading_time(markdown: str) -> int:
    text = markdown or ""
    text = re.sub(r"```[\s\S]*?```", " ", text)
    text = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", text)
    text = re.sub(r"\s", "", text)
    return max(1, round(len(text) / 600))


def slugify_heading(text: str) -> str:
    s = (text or "").lower()
    s = re.sub(r"[^\w가-힣\s-]", "", s, flags=re.UNICODE)
    s = s.strip()
    s = re.sub(r"\s+", "-", s)[:60]
    return s or "section"


def esc(s: str) -> str:
    return html.escape(s or "", quote=True)


# 단독 줄 유튜브 링크(<p><a>…</a></p>)를 반응형 임베드로 (common.js embedYouTube 포팅)
_YT_RE = re.compile(
    r'<p>\s*<a href="https?://(?:www\.)?(?:youtube\.com/watch\?v=|youtu\.be/|youtube\.com/embed/)([\w-]{11})[^"]*"[^>]*>.*?</a>\s*</p>',
    re.IGNORECASE | re.DOTALL,
)


def embed_youtube(rendered: str) -> str:
    return _YT_RE.sub(
        lambda m: (
            '<div class="video-embed"><iframe '
            f'src="https://www.youtube-nocookie.com/embed/{m.group(1)}" '
            'title="YouTube video player" '
            'allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" '
            "allowfullscreen></iframe></div>"
        ),
        rendered,
    )


# 렌더된 HTML 의 h2/h3 에 고유 id 부여 (common.js buildToc 와 동일한 slug 규칙)
_H_RE = re.compile(r"<h([23])>(.*?)</h\1>", re.IGNORECASE | re.DOTALL)


def add_heading_ids(rendered: str):
    seen: dict[str, int] = {}
    headings: list[tuple[str, int, str]] = []  # (id, level, text)

    def repl(m: re.Match) -> str:
        level = int(m.group(1))
        inner = m.group(2)
        text = re.sub(r"<[^>]+>", "", inner)          # 태그 제거 → 텍스트
        text = html.unescape(text).strip()
        base = slugify_heading(text)
        seen[base] = seen.get(base, 0) + 1
        hid = base if seen[base] == 1 else f"{base}-{seen[base]}"
        headings.append((hid, level, text))
        return f'<h{level} id="{hid}">{inner}</h{level}>'

    return _H_RE.sub(repl, rendered), headings


# 자산 경로 보정: frontmatter/본문의 경로는 blog/ 기준으로 쓰고,
# 출력 위치에 맞는 접두사(index=./, post 페이지=../)를 붙인다.
# 절대 URL·data:·//·/ 로 시작하면 그대로 둔다.
_ABS_RE = re.compile(r"^(https?:|data:|mailto:|//|/|#)", re.IGNORECASE)


def asset(prefix: str, path: str) -> str:
    if not path or _ABS_RE.match(path):
        return path
    return prefix + re.sub(r"^\./", "", path)


# 렌더된 본문의 상대 경로 자산(src/href)을 post 페이지 기준(../)으로 보정
def reroot_body(rendered: str) -> str:
    def fix(m: re.Match) -> str:
        attr, url = m.group(1), m.group(2)
        return f'{attr}="{asset("../", url)}"'

    return re.sub(r'\b(src|href)="([^"]*)"', fix, rendered)


def fmt_date(iso: str) -> str:
    try:
        y, m, d = (int(x) for x in str(iso)[:10].split("-"))
        return f"{y}년 {m}월 {d}일"
    except Exception:
        return str(iso or "")


# ---- 글 로드 ----------------------------------------------------------------
_FM_RE = re.compile(r"^---[ \t]*\n(.*?)^---[ \t]*(?:\n|$)(.*)$", re.DOTALL | re.MULTILINE)


def load_posts(posts_dir: Path):
    if not posts_dir.is_dir():
        raise ValueError(f"원고 폴더가 없습니다: {posts_dir}")
    posts = []
    drafts = 0
    seen = {}
    for path in sorted(posts_dir.glob("*.md")):
        raw = path.read_text(encoding="utf-8-sig")
        m = _FM_RE.match(raw)
        if not m:
            raise ValueError(f"{path.name}: 원고 첫머리의 --- 구분선을 확인하세요.")
        try:
            meta = yaml.safe_load(m.group(1))
        except yaml.YAMLError as error:
            raise ValueError(f"{path.name}: YAML 오류\n{error}") from error
        if not isinstance(meta, dict) or not isinstance(meta.get("published"), bool):
            raise ValueError(f"{path.name}: published에 따옴표 없이 true 또는 false를 쓰세요.")
        if not meta["published"]:
            drafts += 1
            continue

        slug = meta.get("slug")
        if not isinstance(slug, str) or not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug):
            raise ValueError(f"{path.name}: slug에는 영문 소문자와 숫자, 단어 사이 하이픈을 쓰세요.")
        if slug in seen:
            raise ValueError(f"{path.name}: slug '{slug}'가 {seen[slug]}와 중복됩니다.")
        seen[slug] = path.name
        title = meta.get("title")
        if not isinstance(title, str) or not title.strip():
            raise ValueError(f"{path.name}: title을 입력하세요.")
        date = str(meta.get("date", ""))
        try:
            if _date.fromisoformat(date).isoformat() != date:
                raise ValueError
        except ValueError:
            raise ValueError(f"{path.name}: date에 유효한 YYYY-MM-DD 날짜를 쓰세요.") from None
        tags = meta.get("tags", [])
        if not isinstance(tags, list) or not all(isinstance(t, str) and t.strip() for t in tags):
            raise ValueError(f'{path.name}: tags는 문자열 목록이어야 합니다. 예시 ["AI", "웹"]')
        for field in ("cover", "firestoreId", "titleEn"):
            if field in meta and not isinstance(meta[field], str):
                raise ValueError(f"{path.name}: {field} 값은 문자열이어야 합니다.")
        body = m.group(2)
        if not body.strip():
            raise ValueError(f"{path.name}: 공개할 본문이 비어 있습니다.")
        posts.append({
            "slug": slug,
            "title": title,
            "titleEn": meta.get("titleEn", "").strip(),
            "date": date,
            "tags": tags,
            "cover": meta.get("cover", ""),
            "firestoreId": meta.get("firestoreId", ""),
            "body": body,
            "_file": path.name,
        })
    # 최신 글이 앞에 (날짜 내림차순, 동일 날짜는 파일명 역순)
    posts.sort(key=lambda p: (p["date"], p["_file"]), reverse=True)
    return posts, drafts


# ---- 페이지 템플릿 ----------------------------------------------------------
HEAD = """<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{title} · purehero Tech Guide</title>
<meta name="description" content="{desc}">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{desc}">
<meta property="og:type" content="article">
{og_image}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Playfair+Display:wght@600;700;800;900&family=Noto+Sans+KR:wght@400;500;700&family=Noto+Serif+KR:wght@600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="../style.css">
<link id="hljs-light" rel="stylesheet" href="https://cdn.jsdelivr.net/npm/highlight.js@11/styles/github.min.css">
<link id="hljs-dark" rel="stylesheet" href="https://cdn.jsdelivr.net/npm/highlight.js@11/styles/github-dark.min.css" disabled>
<script src="../theme-init.js"></script>
</head>
<body data-slug="{slug}" data-basedir="../">
<div class="read-progress" id="readProgress"></div>

<main class="layout" id="layout">
  <article>
    <div id="articleRoot">
      <div class="article-head">
        <span class="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <div class="meta">
          <span>{date_fmt}</span>
          <span>·</span><span>약 {rt}분 읽기</span>
          <span id="viewCount" class="views" hidden></span>
        </div>
        <div class="tags">{tags}</div>
        {cover}
      </div>
      <div class="article" id="articleBody">{body}</div>
      <div class="btn-row share-row">
        <button class="btn" id="copyLinkBtn" type="button">🔗 링크 복사</button>
      </div>
      <nav class="post-nav" id="postNav">{postnav}</nav>
    </div>

    <section id="comments" class="comments">
      <h2>댓글 <span id="commentCount"></span></h2>
      <div id="commentList"></div>
      <div id="commentFormWrap"></div>
    </section>
  </article>

  <aside class="sidebar">
    <div class="side-box toc-box hidden" id="tocBox">
      <h3>목차</h3>
      <nav id="toc" class="toc"></nav>
    </div>
  </aside>
</main>

<script type="module" src="../post.js"></script>
</body>
</html>
"""


def render_post_page(post, older, newer):
    rendered = embed_youtube(md.render(post["body"]))
    rendered, _headings = add_heading_ids(rendered)
    rendered = reroot_body(rendered)

    tags_html = "".join(
        f'<a class="tag" href="../index.html?tag={esc(t)}">{esc(t)}</a>' for t in post["tags"]
    )
    cover = asset("../", post["cover"])
    cover_html = f'<img class="cover" src="{esc(cover)}" alt="">' if cover else ""
    og_image = f'<meta property="og:image" content="{esc(cover)}">' if cover else ""

    def nav_item(p, cls, label):
        if not p:
            return f'<span class="pn {cls} empty-slot"></span>'
        return (
            f'<a class="pn {cls}" href="./{esc(p["slug"])}.html">'
            f'<span class="pn-label">{label}</span>'
            f'<span class="pn-title">{esc(p["title"])}</span></a>'
        )

    postnav = nav_item(older, "prev", "← 이전 글") + nav_item(newer, "next", "다음 글 →")

    return HEAD.format(
        title=esc(post["title"]),
        desc=esc(excerpt_from(post["body"])),
        og_image=og_image,
        slug=esc(post["slug"]),
        eyebrow=esc(post["tags"][0] if post["tags"] else "GUIDE"),
        date_fmt=fmt_date(post["date"]),
        rt=reading_time(post["body"]),
        tags=tags_html,
        cover=cover_html,
        body=rendered,
        postnav=postnav,
    )


# ---- index.html JSON 아일랜드 갱신 ------------------------------------------
ISLAND_RE = re.compile(
    r'(<script id="posts-data" type="application/json">)(.*?)(</script>)',
    re.DOTALL,
)


def inline_json(value) -> str:
    # 글의 예제에 닫는 script 태그가 있어도 목록 데이터가 중간에 끊기지 않게 한다.
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")


def render_index(template: str, pub_posts) -> str:
    data = [
        {
            "slug": p["slug"],
            "title": p["title"],
            **({"titleEn": p["titleEn"]} if p["titleEn"] else {}),
            "excerpt": excerpt_from(p["body"]),
            "coverImage": asset("./", p["cover"]),
            "tags": p["tags"],
            "date": p["date"],
        }
        for p in pub_posts
    ]
    payload = inline_json(data)
    text, count = ISLAND_RE.subn(lambda m: m.group(1) + payload + m.group(3), template)
    if count != 1:
        raise ValueError("blog/index.html에 posts-data 블록이 정확히 하나 있어야 합니다.")
    return text


# ---- post.html 리다이렉터 (예전 ?id= 링크 호환) -----------------------------
REDIRECT_TMPL = """<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<title>이동 중… · purehero Tech Guide</title>
<script>
  // 예전 링크(post.html?id=<firestoreId> 또는 ?slug=)를 새 정적 경로로 넘긴다.
  var MAP = {map};
  var q = new URLSearchParams(location.search);
  var slug = q.get("slug") || MAP[q.get("id")] || "";
  location.replace(slug ? ("./p/" + slug + ".html") : "./index.html");
</script>
</head>
<body></body>
</html>
"""


def render_redirect(pub_posts) -> str:
    idmap = {p["firestoreId"]: p["slug"] for p in pub_posts if p["firestoreId"]}
    return REDIRECT_TMPL.format(map=inline_json(idmap))


# ---- 메인 ------------------------------------------------------------------
def build_blog(source: Path, output: Path):
    # 원고와 템플릿을 모두 검증하고 렌더링한 뒤에만 기존 산출물을 갱신한다.
    pub, drafts = load_posts(source / "posts")
    index = render_index((source / "index.html").read_text(encoding="utf-8"), pub)
    redirect = render_redirect(pub)
    pages = {}
    for i, post in enumerate(pub):
        older = pub[i + 1] if i + 1 < len(pub) else None
        newer = pub[i - 1] if i - 1 >= 0 else None
        pages[post["slug"]] = render_post_page(post, older, newer)

    detail = output / "p"
    detail.mkdir(parents=True, exist_ok=True)
    for slug, page in pages.items():
        (detail / f"{slug}.html").write_text(page, encoding="utf-8")
    (output / "index.html").write_text(index, encoding="utf-8")
    (output / "post.html").write_text(redirect, encoding="utf-8")
    for old in detail.glob("*.html"):
        if old.stem not in pages:
            old.unlink()
    print(f"블로그 빌드 완료 — 공개 {len(pub)}편, 초안 {drafts}편 제외")
    return pub


if __name__ == "__main__":
    try:
        build_blog(BLOG, BLOG)
    except (ValueError, OSError) as error:
        sys.exit(f"빌드 실패 — {error}")
