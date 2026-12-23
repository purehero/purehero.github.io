"""원고에서 블로그를 새로 만들고 검사한 전체 GitHub Pages 배포본을 준비한다."""
import argparse
import json
import re
import shutil
import sys
import tempfile
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

from build import BLOG, ISLAND_RE, build_blog, esc


HOME_POSTS_RE = re.compile(r"(<!-- latest-posts -->).*?(<!-- /latest-posts -->)", re.DOTALL)
TAG_NAMES = {"보안": "Security", "게임": "Games", "웹": "Web", "데이터 분석": "Data analysis",
             "하우투": "How-to", "팁": "Tips", "개발": "Development", "개인정보": "Privacy"}


def render_home(template: str, posts) -> str:
    """블로그와 동일한 공개 순서로 메인에 최신 글 네 편을 미리 렌더링한다."""
    rows = []
    for post in posts[:4]:
        slug, date = post["slug"], post["date"]
        tags = post["tags"][:2] or ["Blog"]
        names = " · ".join(TAG_NAMES.get(tag, tag) for tag in tags)
        icon = next((symbol for tag, symbol in (("보안", "shield"), ("데이터 분석", "chart"),
                                               ("웹", "code"), ("AI", "star")) if tag in tags), "notes")
        title = esc(post["title"])
        english = esc(post["titleEn"]) or title
        rows.append(f'''        <a href="./blog/p/{slug}.html" data-post="{slug}">
          <i><svg aria-hidden="true"><use href="#{icon}"/></svg></i>
          <small data-en="{esc(names)}">{esc(" · ".join(tags))}</small>
          <h3 data-en="{english}">{title}</h3>
          <time datetime="{date}">{date.replace("-", ".")}</time>
          <svg aria-hidden="true"><use href="#go"/></svg>
        </a>''')
    if not rows:
        rows.append('        <p data-en="No posts yet.">아직 발행된 글이 없습니다.</p>')
    content = "\n" + "\n".join(rows) + "\n        "
    result, count = HOME_POSTS_RE.subn(lambda m: m[1] + content + m[2], template)
    if count != 1:
        raise ValueError("index.html에 latest-posts 블록이 정확히 하나 있어야 합니다.")
    return result


def redirect_legacy_posts(site: Path, posts):
    # 이전 Pages의 Jekyll이 날짜가 붙은 원고에 별도의 공개 주소를 만들었다.
    for post in posts:
        slug = post["slug"]
        stem = f"{post['date']}-{slug}"
        if post["_file"] != f"{stem}.md":
            continue
        url = f"../p/{slug}.html"
        alias = site / "blog" / "posts" / f"{stem}.html"
        alias.parent.mkdir(exist_ok=True)
        alias.write_text(
            '<!doctype html><html lang="ko"><meta charset="utf-8"><title>글로 이동</title>\n'
            f'<link rel="canonical" href="https://purehero.github.io/blog/p/{slug}.html">\n'
            f'<meta http-equiv="refresh" content="0;url={url}">\n'
            f'<a href="{url}">글로 이동</a></html>\n',
            encoding="utf-8",
        )


def copy_static(root: Path, site: Path, posts):
    # 배포 대상만 복사한다. blog/p, index.html, post.html은 원고에서 다시 만든다.
    home = render_home((root / "index.html").read_text(encoding="utf-8"), posts)
    (site / "index.html").write_text(home, encoding="utf-8")
    shutil.copyfile(root / "app-ads.txt", site / "app-ads.txt")
    for name in ("404.html", "CNAME", "robots.txt", "sitemap.xml", "favicon.ico"):
        if (root / name).is_file():
            shutil.copyfile(root / name, site / name)
    ignore = shutil.ignore_patterns(".*", "node_modules", "_network", "tests", "*.md", "__pycache__")
    for name in ("apps", "doc", "site", "video", "blog/assets"):
        shutil.copytree(root / name, site / name, ignore=ignore, symlinks=True)
    for name in ("auth.js", "common.js", "firebase-config.js", "post.js", "templates.js", "theme-init.js", "style.css"):
        shutil.copyfile(root / "blog" / name, site / "blog" / name)
    for file in site.rglob("*"):
        if file.is_symlink():
            raise ValueError(f"배포 파일에 심볼릭 링크가 있습니다: {file.relative_to(site)}")


class PolicyInfo(HTMLParser):
    """공개 방침마다 다른 언어 전환 방식에서 제목과 지원 언어만 읽는다."""

    def __init__(self):
        super().__init__()
        self.title = ""
        self.in_title = False
        self.languages = set()

    def handle_starttag(self, tag, attrs):
        self.in_title = tag == "title"
        a = dict(attrs)
        for lang in ("ko", "en"):
            if (a.get("lang") == lang or a.get("data-lang") == lang
                    or a.get("id") in (lang, f"lang-{lang}") or f"data-{lang}" in a):
                self.languages.add(lang)

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title += data


def public_policies(site: Path):
    # 공개된 패키지별 index.html만 대상이다. 삭제 안내, 가이드, 업무 문서는 제외한다.
    policies = []
    for page in sorted((site / "doc/privacy").glob("*/index.html")):
        package = page.parent.name
        if not re.fullmatch(r"[A-Za-z]\w*(?:\.[A-Za-z]\w*)+", package, re.ASCII):
            continue
        info = PolicyInfo()
        info.feed(page.read_text(encoding="utf-8"))
        info.close()
        title = re.split(r"개인정보\s*처리\s*방침|Privacy Policy", info.title, maxsplit=1, flags=re.I)[0]
        policies.append({"package": package, "name": title.strip(" \n—-·|/") or package,
                         "languages": sorted(info.languages, reverse=True)})
    return policies


class LocalLinks(HTMLParser):
    """외부 요청 없이 목록, 본문, 홈에서 참조한 로컬 파일을 검사한다."""

    def __init__(self, site: Path, page: Path):
        super().__init__()
        self.site = site
        self.page = page.relative_to(site)
        self.base = "https://purehero.github.io/" + self.page.as_posix()
        self.errors = []

    def handle_starttag(self, tag, attrs):
        for name, value in attrs:
            if name not in ("src", "href", "poster") or not value or value.startswith("#"):
                continue
            link = urlsplit(urljoin(self.base, value))
            if link.hostname != "purehero.github.io":
                continue
            target = (self.site / unquote(link.path).lstrip("/")).resolve()
            if target.is_dir():
                target /= "index.html"
            if not target.is_relative_to(self.site) or not target.is_file():
                self.errors.append(f"{self.page}:{self.getpos()[0]} — 파일 없음: {value}")


def check_site(site: Path):
    blog = site / "blog"
    index = (blog / "index.html").read_text(encoding="utf-8")
    posts = json.loads(ISLAND_RE.search(index).group(2))
    pages = sorted((blog / "p").glob("*.html"))
    if sorted(post["slug"] for post in posts) != sorted(page.stem for page in pages):
        raise ValueError("블로그 목록과 생성된 글 주소가 일치하지 않습니다.")

    errors = []
    admin = site / "site/admin/index.html"
    if admin.is_file():
        pages.append(admin)
    for page in [site / "index.html", blog / "index.html", *pages, *(blog / "posts").glob("*.html")]:
        links = LocalLinks(site, page)
        links.feed(page.read_text(encoding="utf-8"))
        links.close()
        errors.extend(links.errors)
    if errors:
        raise ValueError("\n".join(errors))


def build_site(root: Path, output: Path):
    if output.exists():
        raise ValueError(f"출력 경로가 이미 있습니다. 새 경로를 지정하세요: {output}")
    with tempfile.TemporaryDirectory() as work:
        site = Path(work).resolve() / "pages"
        posts = build_blog(root / "blog", site / "blog")
        redirect_legacy_posts(site, posts)
        copy_static(root, site, posts)
        admin = site / "site/admin"
        if (admin / "index.html").is_file():
            (admin / "public-policies.json").write_text(
                json.dumps(public_policies(site), ensure_ascii=False), encoding="utf-8")
        check_site(site)
        shutil.move(site, output)
    print(f"사이트 검사 완료 — {output}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="새로 생성할 배포 폴더")
    args = parser.parse_args()
    try:
        build_site(BLOG.parent, args.output)
    except (ValueError, OSError) as error:
        sys.exit(f"사이트 빌드 실패 — {error}")
