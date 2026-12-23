"""원고만 바뀐 체크아웃에서 실제 배포 경로를 검사한다."""
import json
import re
import shutil
import tempfile
import unittest
from pathlib import Path

import yaml

from build import BLOG, ISLAND_RE, build_blog
from pages import build_site


class PagesTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name) / "repo"
        self.out = Path(tmp.name) / "release"
        self.blog = self.root / "blog"
        self.posts = self.blog / "posts"
        self.posts.mkdir(parents=True)
        shutil.copyfile(BLOG / "index.html", self.blog / "index.html")
        for file in BLOG.glob("*.js"):
            shutil.copyfile(file, self.blog / file.name)
        self.write("index.html", '<a href="./blog/">글 목록</a>\n'
                   '<!-- latest-posts -->이전 목록<!-- /latest-posts -->')
        for path in ("app-ads.txt", "apps/stack-battle/index.html", "site/index.html",
                     "video/demo.mp4", "doc/privacy/app/index.html", "blog/style.css",
                     "blog/assets/img/test.svg"):
            self.write(path, "fixture")

    def write(self, path, content):
        target = self.root / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")

    def post(self, name, body="본문", **kwargs):
        meta = {"slug": name, "title": name, "date": "2026-07-10",
                "tags": ["웹"], "published": True, **kwargs}
        header = yaml.safe_dump(meta, allow_unicode=True)
        self.write(f"blog/posts/{name}.md", f"---\n{header}---\n{body}\n")

    def test_only_published_sources_reach_pages(self):
        self.post("new", "![그림](./assets/img/test.svg)\n\n[다른 글](./p/new-guide.html#intro)",
                  title="예제 </script> 태그", firestoreId="old-id")
        self.post("new-guide", date="2026-07-11", cover="./assets/img/test.svg")
        self.post("draft", published=False)
        self.write("blog/p/draft.html", "이전 공개본")
        self.write("blog/p/deleted.html", "제거한 글")
        self.write("apps/stack-battle/_network/node_modules/lib.js", "개발 전용")
        self.write("apps/stack-battle/tests/game.mjs", "테스트")
        self.write("blog/tools/helper.py", "개발 전용")
        original = (self.blog / "index.html").read_bytes()
        build_site(self.root, self.out)
        index = (self.out / "blog/index.html").read_text(encoding="utf-8")
        items = json.loads(ISLAND_RE.search(index).group(2))
        self.assertEqual([p["slug"] for p in items], ["new-guide", "new"])
        self.assertEqual(items[1]["title"], "예제 </script> 태그")
        self.assertIn('"old-id":"new"', (self.out / "blog/post.html").read_text(encoding="utf-8"))
        self.assertIn('src="../assets/img/test.svg"',
                      (self.out / "blog/p/new.html").read_text(encoding="utf-8"))
        self.assertEqual(original, (self.blog / "index.html").read_bytes())
        for path in ("blog/posts", "blog/tools", "blog/p/draft.html", "blog/p/deleted.html",
                     "apps/stack-battle/_network", "apps/stack-battle/tests"):
            self.assertFalse((self.out / path).exists(), path)
        for path in ("app-ads.txt", "apps/stack-battle/index.html", "site/index.html",
                     "video/demo.mp4", "doc/privacy/app/index.html"):
            self.assertEqual((self.out / path).read_bytes(), (self.root / path).read_bytes())

    def test_invalid_source_cannot_overwrite_previous_build(self):
        self.post("first")
        build_blog(self.blog, self.blog)
        old = (self.blog / "p/first.html").read_bytes()
        index = (self.blog / "index.html").read_bytes()
        for field, value in (("slug", "first"), ("slug", "../bad"), ("title", " "),
                             ("tags", "AI, 웹"), ("tags", [123]), ("published", "false"),
                             ("date", "2026-02-31"), ("cover", 1), ("titleEn", 123)):
            with self.subTest(field=field, value=value):
                self.post("bad", **{field: value})
                with self.assertRaises(ValueError) as caught:
                    build_blog(self.blog, self.blog)
                self.assertIn("bad.md", str(caught.exception))
                self.assertIn(field, str(caught.exception))
        (self.posts / "bad.md").unlink()
        for text in ("본문만", "---\ntitle: 글\n---\n본문", "---\ntitle: [\n---\n본문"):
            self.write("blog/posts/first.md", text)
            with self.assertRaisesRegex(ValueError, "first.md"):
                build_blog(self.blog, self.blog)
        self.assertEqual(old, (self.blog / "p/first.html").read_bytes())
        self.assertEqual(index, (self.blog / "index.html").read_bytes())

    def test_admin_catalog_only_lists_public_policy_indexes(self):
        self.post("article")
        self.write("site/admin/index.html", "관리자")
        self.write("doc/privacy/com.example.alpha/index.html",
                   '<html lang="ko"><title>가 &amp; 나 개인정보처리방침</title>본문</html>')
        self.write("doc/privacy/com.example.beta/index.html",
                   '<title>Beta — Privacy Policy</title><section id="lang-en"></section>'
                   '<section id="lang-ko"></section>')
        for other in ("privacy/com.example.alpha/delete.html", "guide/com.example.guide/index.html",
                      "works/com.example.work/index.html", "privacy/templates/index.html"):
            self.write(f"doc/{other}", "<title>제외</title>")
        build_site(self.root, self.out)
        catalog = (self.out / "site/admin/public-policies.json").read_text(encoding="utf-8")
        self.assertEqual(json.loads(catalog), [
            {"package": "com.example.alpha", "name": "가 & 나", "languages": ["ko"]},
            {"package": "com.example.beta", "name": "Beta", "languages": ["ko", "en"]},
        ])

    def test_invalid_index_template_stops_build(self):
        self.post("valid")
        self.write("blog/index.html", "<html></html>")
        with self.assertRaisesRegex(ValueError, "posts-data"):
            build_site(self.root, self.out)
        self.assertFalse(self.out.exists())

    def test_old_jekyll_addresses_only_redirect_published_articles(self):
        self.post("2026-07-10-guide", slug="guide", body="공개 글의 본문")
        self.post("2026-07-10-draft", slug="draft", published=False)
        build_site(self.root, self.out)
        aliases = self.out / "blog/posts"
        self.assertEqual([p.name for p in aliases.iterdir()], ["2026-07-10-guide.html"])
        redirect = (aliases / "2026-07-10-guide.html").read_text(encoding="utf-8")
        self.assertIn('content="0;url=../p/guide.html"', redirect)
        self.assertNotIn("공개 글의 본문", redirect)

    def test_missing_cover_image_and_internal_link_stop_release(self):
        self.post("entry", "[이전 글](./p/missing.html)\n\n![이미지](./assets/lost.png)",
                  cover="./assets/absent.svg")
        self.write("blog/p/missing.html", "이전 빌드 결과")
        with self.assertRaises(ValueError) as caught:
            build_site(self.root, self.out)
        for target in ("missing.html", "lost.png", "absent.svg"):
            self.assertIn(target, str(caught.exception))
        self.assertFalse(self.out.exists())

    def test_home_uses_the_latest_four_published_posts_in_blog_order(self):
        for name in ("alpha", "beta", "gamma", "delta", "epsilon"):
            self.post(name, date="2026-12-22")
        self.post("new", date="2026-12-23", title='제목 <b> & "인용"',
                  titleEn='New "post"', tags=["AI", "데이터 분석", "보안"])
        self.post("draft", date="2026-12-24", published=False)
        original = (self.root / "index.html").read_text(encoding="utf-8")
        build_site(self.root, self.out)
        home = (self.out / "index.html").read_text(encoding="utf-8")
        index = (self.out / "blog/index.html").read_text(encoding="utf-8")
        entries = json.loads(ISLAND_RE.search(index).group(2))
        self.assertEqual(re.findall(r'data-post="([^"]+)"', home),
                         [entry["slug"] for entry in entries[:4]])
        self.assertIn('href="./blog/p/new.html"', home)
        self.assertIn('<time datetime="2026-12-23">2026.12.23</time>', home)
        self.assertIn('data-en="New &quot;post&quot;">제목 &lt;b&gt; &amp; &quot;인용&quot;', home)
        self.assertIn('data-en="AI · Data analysis">AI · 데이터 분석</small>', home)
        self.assertEqual(entries[0]["titleEn"], 'New "post"')
        self.assertNotIn("이전 목록", home)
        self.assertNotIn("draft", home)
        self.assertEqual(original, (self.root / "index.html").read_text(encoding="utf-8"))

        # 비공개 처리하면 이전 링크가 사라지고 다섯 번째 글이 메인에 올라온다.
        self.post("new", published=False)
        second = self.out.with_name("next")
        build_site(self.root, second)
        latest = (second / "index.html").read_text(encoding="utf-8")
        self.assertEqual(re.findall(r'data-post="([^"]+)"', latest),
                         [entry["slug"] for entry in entries[1:5]])

    def test_home_with_no_published_posts_and_broken_template(self):
        self.post("draft", published=False)
        build_site(self.root, self.out)
        self.assertIn("아직 발행된 글이 없습니다.", (self.out / "index.html").read_text(encoding="utf-8"))
        for n in (0, 2):
            with self.subTest(blocks=n):
                self.write("index.html", "<!-- latest-posts --><!-- /latest-posts -->" * n)
                with self.assertRaisesRegex(ValueError, "latest-posts"):
                    build_site(self.root, self.out.with_name("broken"))

    def test_missing_manual_link_on_home_still_stops_release(self):
        self.post("draft", published=False)
        self.write("index.html", '<a href="./blog/p/draft.html">추천 글</a>'
                   '<!-- latest-posts --><!-- /latest-posts -->')
        with self.assertRaisesRegex(ValueError, "index.html.*draft.html"):
            build_site(self.root, self.out)
        self.assertFalse(self.out.exists())


if __name__ == "__main__":
    unittest.main()
