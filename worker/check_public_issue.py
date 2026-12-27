#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""주니어 오늘 신문 공개 페이지 자동 검사 (무료 GitHub Actions CI용).

순수 Python 3 표준 라이브러리만 사용합니다. 외부 패키지·시크릿 없음.

검사 대상
  - index.html (오늘 호)
  - issues/*.html (지난 호 아카이브)

검사 항목
  1) 정답·해설·개인정보·학교명 누출 0건
  2) 보안(외부 <script>, javascript: URI, eval, new Function, 위험한 innerHTML 등) 0건
  3) HTML 기본 구조 / 인라인 JS 문법(node --check) / 로컬 상대경로 링크 /
     아카이브 파일명(issues/YYYY-MM-DD.html) 정합성

사용법
  python3 worker/check_public_issue.py
  python3 worker/check_public_issue.py --root /path/to/junior-news-web

종료 코드
  0: 모든 검사 통과 (PASS)
  1: 위반 발견 (FAIL)
"""

from __future__ import annotations

import argparse
import datetime as _dt
import os
import re
import shutil
import subprocess
import sys
import tempfile
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

# ── 허용 문구(오탐 방지) ───────────────────────────────────────────
# index.html에 실제로 노출되는 안내 문구:
#   "(정답표는 공개 저장소 밖에서 따로 관리)"
# 이 문구만 허용하고, 그 밖의 '정답표'는 차단합니다.
DISCLAIMER_RE = re.compile(r"정답표\s*[는은]?\s*공개\s*(?:저장소|페이지)\s*밖")

# '정답:' 뒤에 오는 값이 빈 칸·플레이스홀더이면 UI 문구로 허용합니다.
ANSWER_COLON_RE = re.compile(r"정답\s*[:：]")

ARCHIVE_NAME_RE = re.compile(r"\d{4}-\d{2}-\d{2}\.html\Z")

# 모든 공개 HTML(index.html + issues/*.html)에 적용하는 규칙
GLOBAL_RULES = (
    ("정답키(answer_key) 누출", re.compile(r"(?i)answer[_\-]?key")),
    ("정답 필드(answer) 노출", re.compile(r"""["']answer["']\s*:""")),
    ("해설 필드(explanation) 노출", re.compile(r"""["']explanation["']\s*:""")),
    ("해설지 노출", re.compile(r"해설지")),
    ("학교명 노출", re.compile(r"초등학교|중학교|고등학교|유치원|어린이집")),
    ("휴대폰 번호 노출", re.compile(r"(?<!\d)01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}(?!\d)")),
    ("전화번호 노출", re.compile(r"(?<!\d)0\d{1,2}-\d{3,4}-\d{4}(?!\d)")),
    ("이메일 노출", re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")),
    ("javascript: URI", re.compile(r"(?i)\bjavascript\s*:")),
    ("eval( 사용", re.compile(r"\beval\s*\(")),
    ("new Function 사용", re.compile(r"\bnew\s+Function\s*\(")),
    ("document.write 사용", re.compile(r"\bdocument\s*\.\s*write(?:ln)?\s*\(")),
    ("insertAdjacentHTML 사용", re.compile(r"\binsertAdjacentHTML\s*\(")),
    (
        "위험한 innerHTML 대입",
        re.compile(
            r"\.innerHTML\s*=\s*[^;]{0,300}?(?:"
            r"location\s*(?:\.|\[)|"
            r"document\s*\.\s*(?:URL|cookie|referrer)|"
            r"URLSearchParams|window\s*\.\s*name|localStorage|sessionStorage"
            r")",
            re.I | re.S,
        ),
    ),
)

# 오늘 호(index.html)에만 적용하는 규칙.
# 기존 아카이브 issues/2026-12-26.html은 2026-12-27 정책 이전 호라
# 레거시 `answer:` / `explanation:` 필드를 그대로 보관하므로 제외합니다.
INDEX_ONLY_RULES = (
    ("정답 필드(answer:) 노출", re.compile(r"\banswer\s*:")),
    ("해설 필드(explanation:) 노출", re.compile(r"\bexplanation\s*:")),
)

EXTERNAL_SCRIPT_PREFIXES = ("http://", "https://", "//", "data:", "blob:")


class Problem:
    """검사 위반 1건."""

    __slots__ = ("path", "line", "rule", "message")

    def __init__(self, path: str, line: int, rule: str, message: str):
        self.path = path
        self.line = line
        self.rule = rule
        self.message = message


class PageParser(HTMLParser):
    """HTML에서 로컬 링크·스크립트 정보를 수집합니다."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.refs = []          # (line, tag, attr, value)
        self.scripts = []       # (line, attrs_dict, content)
        self._script_attrs = None
        self._script_line = 0
        self._script_buf = []

    def handle_starttag(self, tag, attrs):
        tag_l = tag.lower()
        line = self.getpos()[0]
        d = {k.lower(): (v or "") for k, v in attrs}

        for attr in ("href", "src"):
            val = d.get(attr, "").strip()
            if val:
                self.refs.append((line, tag_l, attr, val))

        srcset = d.get("srcset", "").strip()
        if srcset:
            for part in srcset.split(","):
                candidate = part.strip().split(" ")[0].strip()
                if candidate:
                    self.refs.append((line, tag_l, "srcset", candidate))

        if tag_l == "script":
            self._script_attrs = d
            self._script_line = line
            self._script_buf = []

    def handle_data(self, data):
        if self._script_attrs is not None:
            self._script_buf.append(data)

    def handle_endtag(self, tag):
        if tag.lower() == "script" and self._script_attrs is not None:
            self.scripts.append(
                (self._script_line, self._script_attrs, "".join(self._script_buf))
            )
            self._script_attrs = None
            self._script_buf = []


def _line_of(text: str, pos: int) -> int:
    return text.count("\n", 0, pos) + 1


def _snippet(text: str, start: int, end: int | None = None, width: int = 70) -> str:
    if end is None:
        end = start
    s = max(0, start - 20)
    e = min(len(text), max(end, start + width))
    frag = re.sub(r"\s+", " ", text[s:e]).strip()
    if s > 0:
        frag = "…" + frag
    if e < len(text):
        frag = frag + "…"
    return frag[:130]


def _is_placeholder_answer(rest: str) -> bool:
    """'정답:' 뒤 내용이 빈 칸·플레이스홀더이면 True."""
    rest = rest.strip()
    if not rest:
        return True
    if rest.startswith(("${", "{{", "<", "_")):
        return True
    # ( ), [ ], ____, … 같은 빈 칸 기호만 있는 경우
    return bool(re.fullmatch(r"[\[\]()\s_.…·\-]+", rest))


def check_html_structure(rel: str, text: str) -> list[Problem]:
    out = []
    if not re.search(r"(?is)\A\ufeff?\s*<!doctype\s+html\b", text):
        out.append(Problem(rel, 1, "HTML 구조", "<!doctype html> 선언이 맨 앞에 없습니다."))
    if not re.search(r"(?i)<html(?:\s|>|$)", text):
        out.append(Problem(rel, 1, "HTML 구조", "<html> 태그가 없습니다."))
    if not re.search(r"(?i)<body(?:\s|>|$)", text):
        out.append(Problem(rel, 1, "HTML 구조", "<body> 태그가 없습니다."))
    # 인포그래픽 안의 SVG <title>과 구분하기 위해 <head> 안의 문서 <title>을 확인합니다.
    head_m = re.search(r"(?is)<head(?:\s[^>]*)?>(.*?)</head>", text)
    head_text = head_m.group(1) if head_m else text
    title_m = re.search(r"(?is)<title[^>]*>(.*?)</title>", head_text)
    if not title_m or not title_m.group(1).strip():
        out.append(Problem(rel, 1, "HTML 구조", "<head> 안에 비어 있지 않은 <title> 태그가 없습니다."))
    return out


def check_text_patterns(rel: str, text: str, is_index: bool) -> list[Problem]:
    out = []

    # 1) '정답표' — 공개 저장소 밖 안내 문구만 허용 (위치 보존을 위해 같은 길이 공백으로 치환)
    cleaned = DISCLAIMER_RE.sub(lambda m: " " * (m.end() - m.start()), text)
    for m in re.finditer(r"정답표", cleaned):
        out.append(
            Problem(
                rel,
                _line_of(text, m.start()),
                "정답표 노출",
                f"허용 문구 외 '정답표'가 있습니다: {_snippet(text, m.start(), m.end())}",
            )
        )

    # 2) '정답:' — 빈 칸·플레이스홀더만 허용
    for m in ANSWER_COLON_RE.finditer(text):
        line_end = text.find("\n", m.end())
        if line_end == -1:
            line_end = len(text)
        rest = text[m.end():line_end].strip()
        if _is_placeholder_answer(rest):
            continue
        out.append(
            Problem(
                rel,
                _line_of(text, m.start()),
                "정답 문구 노출",
                f"'정답:' 뒤에 실제 정답으로 보이는 내용이 있습니다: {_snippet(text, m.start(), min(line_end, m.end() + 40))}",
            )
        )

    # 3) 공통 패턴
    for name, regex in GLOBAL_RULES:
        for m in regex.finditer(text):
            out.append(
                Problem(
                    rel,
                    _line_of(text, m.start()),
                    name,
                    f"패턴 발견: {_snippet(text, m.start(), m.end())}",
                )
            )

    # 4) 오늘 호(index.html) 전용 패턴
    if is_index:
        for name, regex in INDEX_ONLY_RULES:
            for m in regex.finditer(text):
                out.append(
                    Problem(
                        rel,
                        _line_of(text, m.start()),
                        name,
                        f"새 호에는 정답·해설 필드를 넣지 않습니다: {_snippet(text, m.start(), m.end())}",
                    )
                )

    return out


def check_script_src_and_links(root: Path, rel: str, refs) -> list[Problem]:
    out = []
    html_dir = (root / rel).parent
    root_res = root.resolve()

    for line, tag, attr, value in refs:
        v = value.strip()
        if not v:
            continue

        # 외부 <script src="http(s)://..."> / //... / data: / blob: 차단
        if tag == "script" and attr == "src" and v.lower().startswith(EXTERNAL_SCRIPT_PREFIXES):
            out.append(
                Problem(
                    rel,
                    line,
                    "외부 스크립트",
                    f'<script src="{v}"> — 동일 출처 상대경로만 허용합니다.',
                )
            )
            continue

        # 페이지 내부 앵커
        if v.startswith("#"):
            continue

        # 프로토콜-상대 외부 URL
        if v.lower().startswith("//"):
            continue

        parts = urlsplit(v)
        # http:, https:, mailto:, tel:, data:, javascript: 등은 링크 존재 검사에서 제외
        if parts.scheme:
            continue

        path_part = unquote(parts.path)
        if not path_part:
            continue

        target = (html_dir / path_part).resolve()
        try:
            rel_target = target.relative_to(root_res)
        except ValueError:
            out.append(
                Problem(
                    rel,
                    line,
                    "로컬 링크",
                    f'저장소 밖을 가리키는 상대경로: {v}',
                )
            )
            continue

        if not target.is_file():
            out.append(
                Problem(
                    rel,
                    line,
                    "깨진 로컬 링크",
                    f'<{tag} {attr}="{v}"> → 파일 없음: {rel_target.as_posix()}',
                )
            )

    return out


def check_inline_scripts(rel: str, scripts, node_bin: str | None) -> list[Problem]:
    out = []
    if not node_bin:
        return out

    for line, attrs, content in scripts:
        if attrs.get("src", "").strip():
            continue
        if not content.strip():
            continue

        suffix = ".mjs" if attrs.get("type", "").strip().lower() == "module" else ".js"
        with tempfile.TemporaryDirectory(prefix="junior-news-js-") as td:
            js_path = Path(td) / f"inline-script{suffix}"
            js_path.write_text(content, encoding="utf-8")
            try:
                proc = subprocess.run(
                    [node_bin, "--check", str(js_path)],
                    capture_output=True,
                    text=True,
                    timeout=60,
                )
            except (OSError, subprocess.TimeoutExpired) as exc:
                out.append(
                    Problem(rel, line, "인라인 JS 문법", f"node --check 실행 실패: {exc}")
                )
                continue

        if proc.returncode != 0:
            err_lines = [
                ln.strip()
                for ln in (proc.stderr or proc.stdout or "").splitlines()
                if ln.strip()
            ]
            detail = " | ".join(err_lines[:6])[:300]
            out.append(
                Problem(
                    rel,
                    line,
                    "인라인 JS 문법",
                    f"node --check 실패 (HTML {line}행 부근 <script>): {detail}",
                )
            )

    return out


def _gh_escape(msg: str) -> str:
    return msg.replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A")


def _write_step_summary(text: str) -> None:
    path = os.environ.get("GITHUB_STEP_SUMMARY")
    if not path:
        return
    try:
        with open(path, "a", encoding="utf-8") as f:
            f.write(text)
    except OSError:
        pass


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(
        description="junior-news-web 공개 페이지 자동 검사 (무료 CI 검수)"
    )
    parser.add_argument(
        "--root",
        default=None,
        help="저장소 루트 (기본: 이 스크립트가 worker/ 안에 있을 때 그 상위 폴더)",
    )
    args = parser.parse_args(argv)

    script_root = Path(__file__).resolve().parent.parent
    root = Path(args.root).resolve() if args.root else script_root

    if not root.is_dir():
        print(f"[FAIL] 저장소 루트가 없습니다: {root}")
        return 1

    problems: list[Problem] = []
    warnings: list[str] = []

    index_path = root / "index.html"
    files: list[Path] = []
    if index_path.is_file():
        files.append(index_path)
    else:
        problems.append(Problem("index.html", 1, "파일 누락", "index.html 파일이 없습니다."))

    issues_dir = root / "issues"
    archive_files: list[Path] = []
    if issues_dir.is_dir():
        archive_files = sorted(
            p
            for p in issues_dir.iterdir()
            if p.is_file() and p.suffix.lower() == ".html"
        )
    else:
        warnings.append("issues/ 디렉터리가 없어 아카이브 검사를 건너뜁니다.")

    # 아카이브 파일명 형식: issues/YYYY-MM-DD.html (실제 달력 날짜)
    for p in archive_files:
        rel = p.relative_to(root).as_posix()
        if not ARCHIVE_NAME_RE.fullmatch(p.name):
            problems.append(
                Problem(rel, 1, "아카이브 파일명", "파일명이 YYYY-MM-DD.html 형식이 아닙니다.")
            )
            continue
        try:
            _dt.date.fromisoformat(p.stem)
        except ValueError:
            problems.append(
                Problem(rel, 1, "아카이브 파일명", f"실제 달력에 없는 날짜입니다: {p.name}")
            )

    files.extend(archive_files)

    node_bin = shutil.which("node")
    if not node_bin:
        warnings.append(
            "node 실행 파일이 없어 인라인 JS 문법 검사(node --check)를 이 환경에서는 건너뜁니다. "
            "CI(ci.yml)에서는 actions/setup-node@v4로 Node 22를 설치해 이 검사를 실행합니다."
        )

    total_refs = 0
    inline_script_count = 0

    for path in files:
        rel = path.relative_to(root).as_posix()
        try:
            text = path.read_text(encoding="utf-8")
        except UnicodeDecodeError as exc:
            problems.append(Problem(rel, 1, "파일 인코딩", f"UTF-8로 읽을 수 없습니다: {exc}"))
            continue

        is_index = path == index_path

        problems.extend(check_html_structure(rel, text))
        problems.extend(check_text_patterns(rel, text, is_index))

        page = PageParser()
        try:
            page.feed(text)
            page.close()
        except Exception as exc:  # HTMLParser 예외는 드물지만 방어
            problems.append(Problem(rel, 1, "HTML 파싱", f"HTML 파싱 오류: {exc}"))
            continue

        total_refs += len(page.refs)
        for _, attrs, content in page.scripts:
            if not attrs.get("src", "").strip() and content.strip():
                inline_script_count += 1

        problems.extend(check_script_src_and_links(root, rel, page.refs))
        problems.extend(check_inline_scripts(rel, page.scripts, node_bin))

    print(f"[검사] root: {root}")
    print(f"[검사] 대상: {', '.join(p.relative_to(root).as_posix() for p in files) or '(없음)'}")
    print(
        f"[검사] 로컬 링크 {total_refs}개 · 인라인 <script> {inline_script_count}개 · "
        f"node {'사용 가능' if node_bin else '없음'}"
    )

    for w in warnings:
        print(f"[INFO] {w}")

    if problems:
        print(f"\n[FAIL] 공개 페이지 검사 실패 — 위반 {len(problems)}건")
        for p in problems:
            print(f"[FAIL] {p.path}:{p.line} [{p.rule}] {p.message}")
            print(
                f"::error file={p.path},line={p.line}::"
                f"{_gh_escape(p.rule + ' — ' + p.message)}"
            )
        summary_lines = [
            f"## ❌ 공개 페이지 검사 실패 — 위반 {len(problems)}건",
            "",
            "| 파일 | 행 | 규칙 | 내용 |",
            "|---|---:|---|---|",
        ]
        for p in problems[:50]:
            msg = p.message.replace("|", "\\|").replace("\n", " ")[:160]
            summary_lines.append(f"| `{p.path}` | {p.line} | {p.rule} | {msg} |")
        if len(problems) > 50:
            summary_lines.append("")
            summary_lines.append(f"… 외 {len(problems) - 50}건")
        _write_step_summary("\n".join(summary_lines) + "\n")
        return 1

    print(
        f"[PASS] 공개 페이지 검사 통과 — HTML {len(files)}개, "
        f"로컬 링크 {total_refs}개, 위반 0건"
    )
    _write_step_summary(
        f"## ✅ 공개 페이지 검사 통과\n\n"
        f"- HTML {len(files)}개: {', '.join(p.relative_to(root).as_posix() for p in files)}\n"
        f"- 로컬 링크 {total_refs}개 · 인라인 `<script>` {inline_script_count}개\n"
        f"- 위반 0건\n"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
