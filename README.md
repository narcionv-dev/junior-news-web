# 📰 주니어 오늘 신문 — 웹사이트 + 퀴즈 결과 수집 패키지

아들 **정연이(초6)**가 매일 아침 읽는 우리 집 어린이 신문(어린이조선일보 스타일)의 **웹 시안**과,
정연이가 「오늘의 퀴즈」를 풀면 **부모님 텔레그램으로 즉시 알림이 가고 노션 DB에 1건씩 기록**되는
**Cloudflare Worker** 패키지입니다.

> **배포 상태 (2026-12-26)**: GitHub Pages 공개 완료 — <https://narcionv-dev.github.io/junior-news-web/>
> (`narcionv-dev/junior-news-web` public, `main` / root). 아직 **미리보기 모드**(`QUIZ_API_URL = ''`)이고,
> 아래 「배포 3단계」 중 2단계(Worker)·3단계(노션 DB)는 아직 하지 않았습니다.
>
> **2026-12-28(월) 제362호 발행 (Draft PR `feat/issue-2026-12-28`)**: 오늘 호가 `index.html`(첫 화면)이 되고,
> 2026-12-27 제361호는 `issues/2026-12-27.html`로 옮겨 **호 아카이브**로 그대로 보관합니다(12-26 제360호도 유지).
> 페이지 위쪽의 「📚 호 아카이브」 막대로 오늘 호 ↔ 지난 호를 오갈 수 있어요.
>
> **2026-12-27(일) 제361호 발행 (Draft PR `feat/issue-2026-12-27`)**: 일요일 주간 복습 특별판. 오늘 호가 `index.html`이 되고
> 2026-12-26 제360호는 `issues/2026-12-26.html`로 아카이브했습니다.

---

## 1. 폴더 구성

| 경로 | 역할 |
|---|---|
| `index.html` | **오늘 호(2026-12-28 월요일 제362호) 단일 HTML/CSS/JS 신문 웹페이지** (모바일·태블릿·PC 반응형). 기사·영어·오늘의 퀴즈·기록 미리보기까지 모두 이 파일 하나. |
| `issues/2026-12-27.html` | **지난 호(2026-12-27 제361호 · 일요일 주간 복습 특별판) 아카이브** — 지면 그대로 보관. 자산 경로만 `../assets/`로 바꾸고 「호 아카이브」 막대를 새로 연결했어요. |
| `issues/2026-12-26.html` | **지난 호(2026-12-26 제360호) 아카이브** — v4 지면 그대로 보관. 자산 경로만 `../assets/`로 바꾸고 「호 아카이브」 막대를 넣었어요. |
| `assets/` | **자체 생성 일러스트**(저작권 걱정 없는 AI 생성 이미지, 텍스트·로고 없음) — 12-26호 5장(`hero-winter.jpg`·`science-jwst.jpg`·`sports-curling.jpg`·`game-ice-cave.jpg`·`game-switch-adventure.jpg`) + 12-27호 4장(`hero-game-timer.jpg` 1면·`science-starship.jpg` 과학·`science-animal-sounds.jpg` 동물·`culture-starry-night.jpg` 문화) + 12-28호 4장(`hero-winter-break.jpg` 1면·`science-mini-camera.jpg` 과학·`culture-geminid-waterfall.jpg` 문화·`history-xray.jpg` 역사), 각 147~232KB JPEG |
| `worker/index.js` | **Cloudflare Worker** — `POST /submit-quiz` 검증·재채점 → 텔레그램 알림 + 노션 DB 기록 |
| `worker/wrangler.toml` | Worker 설정(이름, 진입점, CORS 허용 오리진). 시크릿은 여기에 없음 |
| `worker/.gitignore` | `.dev.vars`·`.wrangler/`가 git에 올라가지 않게 보호 |
| `.tests/` | 검증 스크립트(`run_worker_tests.py`, `run_ui_tests.py`, `worker-test.html`)와 결과 JSON |
| `README.md` | 이 문서 (배포·공동 편집 안내) |

관련 스크린샷(`/workspace/downloads/`):

- `junior-news-v2-pc.png` — PC 1440px 전체 지면 (2026-12-26 종합 어린이 신문 v2)
- `junior-news-v2-mobile.png` — 모바일 390px(DPR 2) 전체 지면
- `junior-news-v2-pc-top.png`, `junior-news-v2-mobile-top.png` — 첫 화면
- `junior-news-v2-quiz-result-mobile.png`, `junior-news-v2-quiz-result-card-mobile.png` — 채점 결과·미리보기 모드 화면
- `junior-news-v3-gameinfo-pc.png` — 🎮 게임 정보 섹션 (PC 1440px)
- `junior-news-v3-gameinfo-mobile.png` — 🎮 게임 정보 섹션 (모바일 390px, DPR 2)
- `junior-news-v4-images-pc-top.png` — v4 일러스트 포함 PC 첫 화면(1면 대표 사진)
- `junior-news-v4-images-pc-game.png` — v4 일러스트 포함 PC 게임 정보 섹션
- `junior-news-v4-images-mobile.png` — v4 일러스트 포함 모바일 390px 전체 지면(DPR 2)
- (이전 1호 시안) `junior-news-preview-pc.png`, `junior-news-preview-mobile.png`

---

## 2. 노션 검색 결과 (읽기 전용 조회, 2026-12-26 07:10 KST)

연결된 노션(`민균의 Notion`, `narcionv@gmail.com`)에서 아래를 조회했습니다.

| 조회 | 결과 |
|---|---|
| `notion search '주니어'` | 공유된 페이지·데이터 소스 **0건** |
| `notion search '신문'` | 공유된 페이지·데이터 소스 **0건** |
| `notion search --sort last_edited_time --limit 30` | 최근 편집 30건(UX/UI 창고, AI 토론방, 리포스트웹 등)에도 「주니어 오늘 신문」 페이지·DB 없음 |

**해석**

- 노션 검색은 **이 연결에 공유된 것만** 보여 줍니다. 결과 0건은 "노션에 없다"가 아니라
  **"이 연결에 아직 공유되지 않았다"**는 뜻입니다.
- 12-24에 김은지(`@kimeunji212`) 님 쪽에서 「주니어 오늘 신문」 노션 페이지를 만들어
  `narcionv@gmail.com`을 초대하기로 했으니, 그 페이지가 아직 만들어지지 않았거나 공유(Connections)가 안 된 상태입니다.
- 노션에 **새 DB 「주니어 오늘 신문 · 퀴즈 기록」**을 만드는 게 가장 빠릅니다(3단계). 기존 「주니어 오늘 신문」 페이지를
  공동 편집용으로 쓰는 건 기사 초안·아이디어용으로 남겨 두고, **퀴즈 기록은 별도 DB**로 두는 구성을 권합니다.
- 참고: 공유 미니앱 「주니어 오늘 신문」(`8b2d73e0-d111-4ad6-803b-93f309a9594a`)은 김은지 님 소유(`role: member`)라
  페이지 원본은 pull할 수 없고(`not_owner`), 저장된 값만 읽힙니다. 저장된 값에는 12-24·12-25 퀴즈 답안 15개가
  이미 쌓여 있으니 정연이가 꾸준히 풀고 있다는 것도 확인됩니다.

---

## 3. 신문 지면·기능 요약 (v2 · 종합 어린이 신문)

**2026년 12월 28일 월요일 · 제362호** (2026년의 362번째 날, 월요일 아침판) — `index.html`

- **① 사회·경제 (1면)**: 톱 기사 「겨울방학, 알차게 보내려면 ‘계획표’부터!」 — 소년한국일보 12/28 기사(평균 방학 45~60일, 숙제 종류별로 나누기, ‘수학 2시간’보다 ‘수학 문제 5개’처럼 분량으로, 하루 8시간 잠·30분 운동, 학년별 공부·체험 프로그램) 인포그래픽 SVG + 실천 3가지. 사이드: 「국회의원에게 특별한 권리가 있다고요?」(불체포특권·면책특권) · 「한국, 쿠바에 첫 대사관 개관」
- **② 과학·우주**: 피처 「지우개만 한 카메라로 우주에서 지구를 찰칵!」 — 어린이동아 12/28 기사(LG이노텍 500만 화소 카메라 모듈·누리호 5차 초소형 위성 ‘율리시스’·3.7×2.7×2.1cm·12g·영하 50~영상 100℃, 4단계 SVG) · 카드 「달 탐사를 꿈꾸는 초소형 위성 ‘율리시스’」 · 「올해를 빛낸 ‘10대 과학기술 뉴스’ 선정」(소년한국일보 12/28) · 숫자 1컷 「지우개만 한 카메라, 숫자로 보기」
- **③ 스포츠·문화**: 「쌍둥이자리 유성우, 폭포 위에서 쏟아지다」(NASA APOD 2026-12-27 · 중국 윈난성 망위 폭포) · 「전쟁은 아직 끝나지 않았다 — 『슈샤인 보이』」(어린이동아 12/28)
- **④ 역사·상식**: 「‘보이지 않는 빛’ X선, 세상에 알려지다」(1895-12-28 뢴트겐 논문 발표·같은 날 뤼미에르 형제 첫 유료 영화 상영) + 오늘의 역사 달력(1612 갈릴레오 해왕성 관측 · 1895 뢴트겐 · 1973 미국 멸종위기종법)
- **⑤ IT·생활·건강**: 「AI가 더 똑똑한 AI를 만든다? 내년 여름 현실화 가능성」(어린이동아 12/28) · 「VR로 궁궐 누비고 게임까지 — ‘디지털고궁’ 새 단장」(소년한국일보 12/28)
- **⑥ 영어·어휘**: 오늘의 영어 한 마디 `Stick to it!` + 사자성어 `有始有終(유시유종)`·속담 「시작이 반이다」
- **⑦ 🏆 오늘의 퀴즈 — 가족과 함께 맞혀 보기**: 오늘 호 기사에서 낸 5문제(객관식·OX) + 서술형. **정답·해설은 공개 HTML/JS에 넣지 않았어요**(`QUIZ.mode = 'family_review'`).
- **⑧ 🎮 게임 정보 & 😄 오늘의 아재개그**: 오늘의 아재개그(썰렁해) + 12-26호 게임 소식 다시 보기(`issues/2026-12-26.html#game` 링크)
- **📚 호 아카이브 막대**: 제호 아래에서 오늘 호(제362호) ↔ `issues/2026-12-27.html`(제361호) ↔ `issues/2026-12-26.html`(제360호)을 오가요. 최신 호는 항상 `index.html`이에요.

---

**2026년 12월 27일 일요일 · 제361호** (2026년의 361번째 날, 일요일 주간 복습 특별판) — `issues/2026-12-27.html` (지난 호 아카이브)

- **① 사회·경제 (1면)**: 톱 기사 「게임 시간, 스스로 조절하면 공부 의욕도 쑥쑥」 — 문화체육관광부·한국콘텐츠진흥원 ‘2026 게임이용자 패널 연구’(12/22 발표, 3,567명 조사) 인포그래픽 SVG + 실천 3가지. 사이드: 「‘학업 성취 만족도’란?」·「게임 문해력이란?」
- **② 과학·우주**: 피처 「스페이스X, 사상 첫 로켓 ‘더블 캐치’ 성공」(16차 시험발사·22시간·14바퀴·스타링크 위성 24개·기계 팔 포획, 4단계 SVG) · 카드 「침팬지는 놀 때만 웃고, 돌고래와 앵무새는 기쁠 때도 소리 낸다?」(PNAS 연구) · 「허블 망원경, 별이 행성의 대기를 ‘빨아들이는’ 모습을 보다」(DS 투카나에 A b) · 숫자 1컷 「22시간 동안 지구를 14바퀴!」
- **③ 스포츠·문화**: 「별이 빛나는 밤 — 장프랑수아 밀레」(NASA APOD 2026-12-26) · 「밀레를 존경한 반 고흐도 ‘별이 빛나는 밤’을 그렸어요」
- **④ 역사·상식**: 「22살 다윈을 태운 비글호, 바다로 떠났다」(1831-12-27 출항) + 오늘의 역사 달력(1822 파스퇴르 출생 · 1831 비글호 출항 · 1945 IMF·세계은행 공식 출범)
- **⑤ IT·생활·건강**: 「게임 시간, 스스로 지키는 3가지 약속」 · 「부모님이 존중해 주면 게임 습관도 좋아져요」
- **⑥ 영어·어휘**: 오늘의 영어 한 마디 `Reuse it!` + 사자성어 `一擧兩得(일거양득)`·속담 「티끌 모아 태산」
- **⑦ 🏆 일요일 주간 복습 — 가족과 함께 맞혀 보기**: 12-26호·12-27호 핵심 상식 복습 5문제(객관식·OX) + 서술형. **정답·해설은 공개 HTML/JS에 넣지 않았어요**(`QUIZ.mode = 'family_review'`). 답을 고르면 ‘내가 고른 답’만 정리되고, 정답은 기사를 다시 읽으며 가족과 함께 확인해요.
- **⑧ 🎮 게임 정보 & 😄 오늘의 아재개그**: 오늘의 아재개그(천도복숭아) + 12-26호 게임 소식 다시 보기(`issues/2026-12-26.html#game` 링크)
- **📚 호 아카이브 막대**: 제호 아래에서 오늘 호 ↔ 지난 호(`issues/2026-12-26.html`)를 오가요. 최신 호는 항상 `index.html`이에요.

---

**2026년 12월 26일 토요일 · 제360호** (2026년의 360번째 날) — `issues/2026-12-26.html` (지난 호 아카이브)

- **어린이조선일보 스타일**: 가운데 제호 「주니어 오늘 신문」, 위·아래 괘선, 영어 부제 `JUNIOR TODAY NEWS`, 날짜·호수·발행 줄
- **상단 섹션 점프 네비게이션(스크롤 고정)**: 전체 · 사회·경제 · 과학·우주 · 스포츠·문화 · 역사·상식 · IT·생활 · 영어·어휘 · 퀴즈 · 🎮 게임 정보
  (분야별 색 점, 현재 보고 있는 섹션 활성 표시, 모바일에서는 가로 스크롤)
- **① 사회·경제 (1면)**: 톱 기사 「겨울 감기, 왜 이렇게 잘 걸릴까?」(인포그래픽 SVG + 실천 3가지)
  - 사이드 뉴스 2개: 「용돈 1만 원, 왜 고민될까?」(희소성·기회비용), 「눈은 왜 하얗게 보일까?」
- **② 과학·우주**: 피처 「150만 km 밖에서 우주를 보는 눈 — 제임스 웹 우주망원경」(발사 5주년, L2·6.5m 주거울 18조각·차양막 5겹, SVG 인포그래픽)
  - 카드: 「눈 결정은 왜 육각형일까?」(육각 눈결정 SVG), 「고양이는 왜 좁은 상자를 좋아할까?」
  - **재미있는 숫자·그래프 1컷**: 「물은 4℃에서 가장 무거워요!」 — 물 1L 무게 막대그래프 + 겨울 호수 단면 SVG
- **③ 스포츠·문화**: 「빙판 위의 체스 — 컬링」(스톤 17~20 kg·아일사 크레이그 화강암·2026 밀라노-코르티나 동계올림픽, SVG), 「12월 26일은 ‘박싱 데이’」
- **④ 역사·상식**: 「크리스마스 밤, 얼어붙은 강을 건너라!」(1776.12.26 트렌턴 전투·워싱턴, 야간 도하 SVG) + 「오늘의 역사 달력」(1776 트렌턴 / 1898 라듐 발표 / 1991 소련 해체)
- **⑤ IT·생활·건강**: 「한파특보, 얼마나 추우면 발표될까?」(기상청 한파주의보 −12℃·경보 −15℃ 기준), 「AI가 말한 정보, 그대로 믿어도 될까?」(환각·개인정보·교차 확인)
- **⑥ 영어·어휘**: 오늘의 영어 한 마디 `Bundle up!` + 사자성어 `三寒四溫(삼한사온)`·속담 「겨울이 지나지 않고 봄이 오랫나」
- **⑦ 오늘의 퀴즈 도전!**
  - 푸는 사람 선택: 기본 **정연**, `직접 입력`으로 다른 이름(최대 10자) 가능
  - **객관식·OX 5문제(q1~q5, 각 1점)** — 사회·경제(객관식) · 과학·우주(OX) · 스포츠·문화(객관식) · 역사(객관식) · 영어·어휘(OX)
  - + **6번 서술형 「생각해 보기」** (200자, 점수 없음)
  - `[정답 확인하고 보내기]` → 즉시 점수(`N/5점`), 별 5칸, 문제별 정답/오답 표시, 친절한 해설
  - 서술형을 비워 두고 누르면 한 번만 다정하게 되묻고, 한 번 더 누르면 `(비어 있음)`으로 보냄
  - `[다시 풀기]`로 처음부터 다시
- **⑧ 🎮 게임 정보 (v3 추가)** — 요즘 인기 게임 소식·꿀팁 (초등 6학년 눈높이, 2026-12-26 기준 공식 발표 확인)
  - 핫뉴스 카드 4개(게임별 배지 색 구분): **포켓몬고**(오늘 11~17시 ‘칭칭 해츨링 데이’, 2km 알·부화 캔디 2배·알 거리 1/2, 겨울 시즌 Daydream Destinations·Winter Holiday 12/22~28) · **마인크래프트**(12/8 ‘The Deep Freeze’ — Java 26.4·Bedrock 26.70, Ice Caves·frostbite·얼음/눈 벽돌·방해석·주크박스 재생 목록) · **로블록스**(12/16 학부모 안내 — Roblox Kids 5~8세·Roblox Select 9~15세, 자유 채팅 기본 꺼짐·Quick Words, 12/23 텍사스주 $75M 합의) · **닌텐도 스위치 2**(12월 신작 — 제노블레이드 3 Switch 2 Edition 12/3, 몬스터 헌터 와일즈 12/4, 프로페서 레이튼 신작 12/9)
  - **오늘의 게임 안전·건강 팁 3가지** (inline SVG 아이콘): 계정 보안 2단계 인증·비밀번호 공유 금지 / 거래·로벅스 사기 주의 / 눈 건강 20-20-20 규칙(CDC·NEI)
  - **재미있는 게임 상식 한 컷**: NPC(Non-Player Character) · FPS(Frames Per Second) · 이스터 에그
- **자체 생성 일러스트 5장 (v4 추가)**: 1면 대표 사진 「한파주의보 겨울 아침」 · 과학 피처 「제임스 웹 우주망원경」 · 컬링 카드 「빙판 위의 컬링」 · 게임 마인크래프트 카드 「얼음 동굴」 · 게임 스위치 2 카드 「휴대용 게임기와 모험」
  — 모두 `assets/` 상대 경로, `loading="lazy"`, `object-fit: cover` + `aspect-ratio`(PC 16:9·과학 와이드 21:9, 모바일 16:9)로 찌그러짐 없음, 짧은 한국어 캡션
- **반응형**: PC 1440px·태블릿 768/1024px·모바일 360/390px에서 가로 넘침 0, 모바일은 1단 신문
  (모바일에서 기사 그림 SVG는 가로로 살짝 밀어 크게 볼 수 있음)
- **시안 미리보기 모드**: `QUIZ_API_URL`이 비어 있으면 전송하지 않고,
  **"🧪 시안 미리보기 모드 — 실제로는 전송되지 않아요"** 안내와 함께
  **텔레그램 알림 미리보기**·**전송 payload JSON 예시**를 화면에 보여 줍니다.
- 외부 이미지·스크립트 없음(구글 폰트만 선택적 로드, 막히면 시스템 한글 명조/고딕으로 표시). 인쇄용 스타일 포함.
  v3 게임 정보 섹션은 **새 외부 요청 0건**(inline SVG·이모지만 사용).
  v4 일러스트는 저장소 안 `assets/` 파일만 상대 경로로 불러와 **외부 URL·외부 이미지·추적 요청 0건**은 그대로입니다.

> **2026-12-26 v2 변경**: 기존 1면 톱·영어·퀴즈 구조 위에 과학·우주 / 스포츠·문화 / 역사·상식 / IT·생활·건강 / 사자성어·속담 /
> 숫자·그래프 1컷을 더해 7개 분야로 확장했습니다. 퀴즈는 3문제 → 5문제(q1~q5)로 늘리고 Worker 정답표도 함께 맞췄습니다.
> payload JSON 구조(`quizId, student, answers{q1..q5}, essay, score, total, wrong, ...`)는 기존과 호환됩니다.
>
> **2026-12-26 v3 변경**: 상단 네비 9번째 탭 `🎮 게임 정보`와 `#game` 섹션(게임 핫뉴스 4장 + 게임 안전·건강 팁 + 게임 상식)을 **추가만** 했습니다.
> 기존 1~7면 기사·오늘의 퀴즈(q1~q5+서술형)·미리보기 알림·payload JSON·`worker/index.js`는 바꾸지 않았습니다.
> (당초 요청한 미니게임 3종은 사용자 정정 `"아니 게임정보"`로 폐기하고 이 코너로 대체했습니다.)
>
> **2026-12-26 v4 변경**: 정연이가 그림·일러스트도 보면 좋겠다는 요청으로 **자체 생성 일러스트 5장**을 `assets/`에 추가하고
> 1면 대표 사진, 과학 피처, 컬링 카드, 게임 마인크래프트·스위치 2 카드에 `<figure>`+캡션으로 배치했습니다.
> 외부 URL·외부 이미지 0건(로컬 상대 경로만), 기존 7개 분야·`#game`·퀴즈 5문제·서술형·`worker/index.js`는 그대로입니다.

### 기사·퀴즈를 내일 것으로 바꿀 때 (중요!)

`index.html`과 `worker/index.js` **두 곳의 정답을 꼭 함께** 바꿔야 합니다.

1. `index.html` 위쪽 `const QUIZ = { id, issueNo, dateLabel, total, questions: [...] }`
   - `id`를 새 날짜(`'2026-12-27'`)로, `questions[].answer`를 새 정답으로
   - 문제·보기·해설은 HTML의 `fieldset[data-qid="q1~q5"]`·`.feedback`(해설은 JS `QUIZ.questions[].explanation`)에 있음
   - 날짜·호수는 `.dateline`, `.topline`, 발행 줄, 푸터, `<title>`에도 있음
2. `worker/index.js`의 `QUIZZES`에 새 날짜 항목 추가
   - `options`(허용 보기 값), `answer`, `topic`, `issueNo`, `dateLabel`
   - 이걸 빠뜨리면 Worker가 `unknown_quiz`(400)로 거절하거나 점수를 다르게 매깁니다.
3. `worker deploy` 후 브라우저에서 미리보기 → 맞히기/틀리기 두 경우를 한 번씩 테스트
4. **호 아카이브**: 지금 `index.html`을 `issues/YYYY-MM-DD.html`로 옮기고(자산 경로 `../assets/`, 「호 아카이브」 막대 추가), 새 날짜 내용으로 `index.html`을 새로 만들어요. 지난 호는 지우지 않아요.
5. **정답·해설은 공개 저장소에 넣지 않기 (2026-12-27부터)**: 새 호의 `answer`·`explanation`·`answer_key`를 HTML/JS/JSON에 쓰지 않아요. 일요일 주간 복습은 `mode: 'family_review'`로 정답 없이 ‘가족과 함께 맞혀 보기’로 동작하고, 정답표는 공개 저장소 밖에서 따로 관리해요.

---

## 4. 배포 3단계

### 1단계 — GitHub Pages로 공개

```bash
cd /workspace/work/junior-news-web
git init -b main
git add index.html worker README.md
git commit -m "feat: 주니어 오늘 신문 웹 1호 + 퀴즈 결과 Worker"
# GitHub에 public 저장소(narcionv-dev/junior-news-web)를 만든 뒤
git remote add origin https://github.com/narcionv-dev/junior-news-web.git
git push -u origin main
```

1. 저장소 → **Settings → Pages → Source: Deploy from a branch → `main` / `(root)` → Save**
2. 잠시 뒤 공개 주소: `https://narcionv-dev.github.io/junior-news-web/`
   - 무료 계정은 **public 저장소**에서만 GitHub Pages를 씁니다. 신문은 어차피 공개 페이지라 괜찮습니다.
3. 이 단계에서는 `QUIZ_API_URL`을 비워 둔 채로 두어도 미리보기 모드로 잘 열립니다.
4. 2·3단계를 마친 뒤 `index.html` 맨 위의 `QUIZ_API_URL`에 Worker 주소를 넣고 다시 push하면 실제 전송이 시작됩니다.
   - `worker/wrangler.toml`의 `ALLOWED_ORIGINS`에는 `https://narcionv-dev.github.io`가 이미 들어 있어 저장소 이름과 무관하게 동작합니다.
   - 사용자 지정 도메인을 붙이면 그 origin도 `ALLOWED_ORIGINS`에 쉼표로 추가하세요.

### 2단계 — Cloudflare Worker 배포·시크릿 등록

**준비물 (전부 Worker 시크릿으로만 들어가고, 프론트엔드·git에는 절대 남지 않음)**

| 시크릿 이름 | 어디서 얻나 |
|---|---|
| `TELEGRAM_BOT_TOKEN` | 텔레그램 **@BotFather** → `/newbot` → 봇 이름·아이디 → 토큰. 기존 `@aiofficer_bot`과 별개로 **이 신문 전용 봇**을 새로 만드는 걸 권장 |
| `TELEGRAM_CHAT_ID` | 봇과 민균 님(또는 가족방)이 한 번 대화한 뒤 `https://api.telegram.org/bot<토큰>/getUpdates`의 `"chat":{"id": …}` 값. 가족방이면 방 ID도 가능 |
| `NOTION_TOKEN` | [notion.so/my-integrations](https://www.notion.so/my-integrations) → **New integration** → Internal → 권한 **Read content · Insert content** → Internal Integration Secret |
| `NOTION_DB_ID` | 3단계에서 만드는 DB의 32자리 ID (DB 주소 `/…/<32자리>?v=…`에서 `?v` 앞 부분) |
| `SHARE_PASSCODE` *(선택)* | 간단한 공유 코드(예: 가족 숫자 4자리). 설정하면 `X-Passcode` 헤더가 같은 요청만 허용 |

```bash
cd worker
npx wrangler login
npx wrangler deploy
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_CHAT_ID
npx wrangler secret put NOTION_TOKEN
npx wrangler secret put NOTION_DB_ID
npx wrangler secret put SHARE_PASSCODE   # 선택
```

- `npx wrangler deploy`가 출력한 주소(예: `https://junior-news-quiz.<내-서브도메인>.workers.dev`)를 적어 둡니다.
- 로컬에서 Worker를 먼저 시험하려면: `worker/.dev.vars`에 위 값들을 `KEY=값` 줄로 적고 `npx wrangler dev`
- 배포 확인:

```bash
curl -s https://junior-news-quiz.<내-서브도메인>.workers.dev/health
# {"ok":true,"service":"junior-news-quiz","time":"..."}

curl -s -X POST https://junior-news-quiz.<내-서브도메인>.workers.dev/submit-quiz \
  -H "Content-Type: application/json" \
  -H "Origin: https://narcionv-dev.github.io" \
  -H "X-Passcode: <SHARE_PASSCODE를 설정했다면>" \
  -d '{"quizId":"2026-12-26","student":"정연","answers":{"q1":"2","q2":"X","q3":"3"},"essay":"테스트","elapsedSec":10}'
```

- 그다음 `index.html` 맨 위:

```js
const QUIZ_API_URL = 'https://junior-news-quiz.<내-서브도메인>.workers.dev/submit-quiz';
const QUIZ_SHARE_PASSCODE = ''; // SHARE_PASSCODE를 설정했다면 같은 값
```

- `worker/wrangler.toml`의 `ALLOWED_ORIGINS`를 웹 주소에 맞춰 조정(기본값: `https://narcionv-dev.github.io,http://localhost:8080,http://127.0.0.1:8080`).
- ⚠ `SHARE_PASSCODE`는 **브라우저 소스에 보이는 간단한 출입문**입니다. 진짜 비밀(토큰)이 아니며,
  진짜 방어는 아래 「보안 설계」의 CORS·검증·Rate limit·서버 재채점입니다.

**무료 한도**: Workers 무료 플랜은 하루 10만 요청 — 가족이 하루 몇 번 쓰는 용도에는 충분합니다.

### 3단계 — 노션 DB 연결

1. 노션(`민균의 Notion`)에 새 데이터베이스 **「주니어 오늘 신문 · 퀴즈 기록」**을 만든다. (어디든 좋음 — 예: 「주니어 오늘 신문」 페이지 아래)
2. 아래 표와 **이름·종류를 똑같이** 속성을 만든다. (`worker/index.js`의 `NOTION_COLUMNS`와 일치해야 함)

| 속성 이름 | 속성 종류 | 저장되는 값 |
|---|---|---|
| **이름** | 제목(Title) | `정연` (행 제목) |
| **날짜** | 날짜(Date) | `2026-12-26` |
| **호수** | 텍스트 | `제360호` |
| **점수** | 숫자 | `3` |
| **총점** | 숫자 | `3` |
| **틀린 문제** | 텍스트 | `없음` 또는 `2번 (눈송이가 하얗게 보이는 까닭)` |
| **선택 답안** | 텍스트 | `1번 ② · 2번 O · 3번 ③` |
| **서술형 답변** | 텍스트 | 생각해 보기 한 줄 (없으면 `(비어 있음)`) |
| **완료 시각** | 텍스트 | `2026-12-26 07:30 KST` |

3. DB 페이지 오른쪽 위 **`⋯` → Connections(연결) → 만든 Integration 추가** (이 단계를 빼먹으면 노션 저장이 401/404로 실패합니다)
4. DB 주소의 32자리 ID를 복사 → `npx wrangler secret put NOTION_DB_ID`로 등록(또는 교체)
5. Worker는 Notion API 버전 `2022-06-28`, `parent: { database_id }`로 페이지를 만듭니다.
   - Integration 권한: **Read content + Insert content** (수정·삭제 권한은 필요 없음)
6. 선택: 노션 DB 보기에서 **보기(View) → 게시일·이름별 정렬**을 하나 만들어 두면 아이가 푼 흐름이 한눈에 들어옵니다.
7. 기존 김은지 님 쪽 「주니어 오늘 신문」 페이지는 **기사 초안·아이디어 공동 편집**에 쓰고, 이 DB는 **기록 보관**으로 역할을 나눕니다.

---

## 5. 은지 님(`@kimeunji212`)과 함께 편집하는 방법

### 방법 A — GitHub 공동 편집자 (지금 시안 그대로 이어 쓰기)

1. 저장소 → **Settings → Collaborators(또는 Manage access) → Add people** → 김은지 님 GitHub 계정(또는 이메일) 초대 → **Write** 권한
2. `index.html` 한 파일에서 7개 분야 기사·사이드 뉴스 2건·영어 문장·사자성어·숫자 그래프·퀴즈 5문제(q1~q5)+해설을 고치고, `worker/index.js`의 `QUIZZES` 정답도 맞춘 뒤
   **정리된 버전을 한 번에 push**합니다(중간 저장을 여러 번 올리지 않기).
3. 공동 편집 규칙: 같은 날 서로 다른 사람이 고칠 때는 노션 초안에 누가 어느 부분을 맡을지 적어 두고, 합친 뒤 한 번에 배포.

### 방법 B — 노션에 초안, GitHub에 최종본 (역할 나누기)

| 하는 일 | 어디서 | 누가 |
|---|---|---|
| 오늘의 기사·영어·퀴즈 아이디어와 원고 초안, 결론 회의 | 노션 페이지 「주니어 오늘 신문」 | 민균 · 은지 (댓글로 피드백) |
| 초안을 지면(`index.html`)·정답표(`QUIZZES`)에 반영, 배포 | GitHub 저장소 / GitHub Pages | 민균(또는 까비) · 은지가 Write 권한을 받으면 은지도 가능 |
| 정연이의 퀴즈 결과 확인 | 노션 DB 「주니어 오늘 신문 · 퀴즈 기록」 · 텔레그램 알림 | 민균 · 은지 |
| AI에게 수정 부탁 | 각자의 Pickle — 은지 님은 `@kimeunji212` 피클에게, 민균 님은 까비에게 | 각자 |

- 노션 페이지 「주니어 오늘 신문」을 만들 때 **`narcionv@gmail.com`과 은지 님이 쓰는 노션 계정 모두 편집 권한**으로 공유하면
  둘 다 수정·댓글을 달 수 있습니다.
- 이 `README.md`를 은지 님(또는 은지 님 피클)에게 그대로 전달하면, 「기사 갱신 체크리스트」와 속성 표를 보고 같은 방식으로 이어갈 수 있어요.
- 퀴즈 결과에는 정연이 이름·서술형 답변이 담기므로 **노션 DB·GitHub 저장소를 공개(Anyone with the link)로 돌리지 말고**, 노션은 가족 계정만,
  GitHub는 public 저장소여도 **토큰 없이** 돌아가니 안전합니다(아래 보안 참고).

### 기사 갱신 체크리스트 (매일 아침)

- [ ] 날짜·요일·호수(연중 일수) — `title`/`.topline`/`.dateline`/발행 줄/푸터/퀴즈 헤더
- [ ] 1면 톱 기사(제목·부제·본문·팁) + 인포그래픽(그대로 쓰거나 SVG 수정)
- [ ] 사이드 뉴스 2개
- [ ] 오늘의 영어 한 마디(표현·발음·뜻·해석·대화·단어)
- [ ] 퀴즈 5문제(객관식/OX, q1~q5) + 서술형 1문제 + 해설 + `QUIZ.id`·`QUIZ.questions[].answer`
- [ ] `worker/index.js` `QUIZZES[날짜]` 추가(정답·보기·topic) → `npx wrangler deploy`
- [ ] 로컬 미리보기(PC·모바일) → 맞히기/틀리기 두 경우 확인 → push(GitHub Pages 자동 배포)

---

## 6. 전송 흐름과 보안 설계

```
정연이 브라우저(index.html)
   │  POST /submit-quiz  { quizId, student, answers{q1,q2,q3,q4,q5}, essay, elapsedSec, ... }
   ▼
Cloudflare Worker (worker/index.js)   ← 시크릿 4~5개는 여기(env)에만 존재
   ├─ CORS: ALLOWED_ORIGINS 헤더 검사(다른 사이트에서 보내면 403)
   ├─ 본문 8KB 제한 · JSON · 이름(1~12자) · 답안(문제 id·보기 값) · 서술형(≤200자) 검증
   ├─ Rate limit: 같은 IP 5분에 8회 / 전체 5분에 60회 (초과 시 429)
   ├─ (선택) SHARE_PASSCODE 일치 검사 (401)
   ├─ 점수는 클라이언트 값을 믿지 않고 QUIZZES 정답표로 서버 재채점
   ├─ ① 텔레그램 sendMessage  (HTML 이스케이프, 9초 타임아웃)
   └─ ② 노션 pages.create    (9초 타임아웃, 실패해도 나머지 결과 반환)
   ▼
응답 { ok, score, total, wrong, delivered:{telegram, notion} }
   → 화면: ✅ 전송 완료 / ⚠️ 일부만 전송 / 😢 실패 + [다시 보내기]
```

- **프론트엔드에 비밀 값 0**: `index.html`에는 `TELEGRAM_BOT_TOKEN`·`TELEGRAM_CHAT_ID`·`NOTION_TOKEN`·`NOTION_DB_ID`가 전혀 없습니다
  (검증 테스트로 확인). `QUIZ_API_URL`·`QUIZ_SHARE_PASSCODE`만 배포 시 입력합니다.
- **이중 안전장치**: 텔레그램·노션 중 하나가 실패해도 나머지는 전송되고, 화면에 어떤 채널이 실패했는지 표시됩니다.
- **Rate limit 주의**: Worker 메모리 기반이라 인스턴스가 늘면 조금 느슨해질 수 있습니다. 더 단단히 막고 싶으면
  Cloudflare 대시보드 → 이 Worker → **Rate limiting** 규칙(같은 경로·같은 IP 기준)을 하나 추가하면 충분합니다.
- **아는 한계**: 2026-12-26 제360호(아카이브)는 공개 페이지라 정답이 소스에 보입니다. 가족 독서 확인용이라 상관없지만,
  "시험처럼 부정행위 방지"가 필요하면 문제를 매일 바꾸는 것 외에는 방법이 없습니다.
  **2026-12-27 제361호(일요일 주간 복습)부터는 새 호 정답·해설을 공개 HTML/JS에 넣지 않았어요** — 복습 모드(`family_review`)로
  ‘내가 고른 답’만 정리하고 정답은 가족과 함께 기사에서 확인합니다.
- **개인정보**: 정연이 이름·서술형 답변은 Worker → 텔레그램(가족)과 노션 DB(가족)로만 갑니다. 분석·광고 스크립트 없음.

---

## 7. 이번에 검증한 것 (2026-12-26 · 2026-12-27 · 2026-12-28, 로컬)

### 2026-12-28 제362호 + 아카이브 (헤드리스 Chromium, 70 / 70 통과)

- 오늘 호 렌더링: 제호·날짜(2026-12-28 월요일)·제362호·호 아카이브 막대(제361호·제360호)·섹션 8개·네비 9개·본문 기사 문구, 새 일러스트 4장 로드
- 반응형: PC 1440·모바일 390·360 모두 가로 넘침 **0px**
- 퀴즈: 5문제 선택 → ‘내가 고른 답’ 표시·기록 미리보기(정답/점수 미노출)·`다시 풀기` 초기화
- 오류: 콘솔 오류 0 · 페이지 오류 0 · 로컬 4xx 0
- 아카이브 `issues/2026-12-27.html`: 이미지 4장 정상(`../assets/`)·복습 흐름 동작 유지·최신 호(`../index.html`)·12-26호(`./2026-12-26.html`) 링크·가로 넘침 0
- `issues/2026-12-26.html`: 이미지 5장 정상·링크 유지
- 소스 검사: `python3 worker/check_public_issue.py` **PASS (위반 0건)** — `index.html`에 `answer`·`explanation`·`answer_key`·학교명·연락처 없음

### 2026-12-27 제361호 + 아카이브 (헤드리스 Chromium, 56 / 56 통과)

- 오늘 호 렌더링: 제호·날짜(2026-12-27 일요일)·제361호·호 아카이브 막대·섹션 8개·네비 9개·본문 기사 문구, 이미지 4장(신규) 포함 9장 로드
- 반응형: PC 1440·모바일 390·360 모두 가로 넘침 **0px** (모바일 390 전체 높이 약 17,959px, 360 약 18,745px)
- 복습 퀴즈: 5문제 선택 → ‘내가 고른 답’ 표시·기록 미리보기(정답/점수 미노출)·`다시 풀기` 초기화·제출 잠금
- 오류: 콘솔 오류 0 · 페이지 오류 0, 외부 요청은 Google Fonts만(외부 이미지·스크립트 0)
- 아카이브 `issues/2026-12-26.html`: 이미지 5장 정상(../assets/)·기존 채점 5/5 동작 유지·최신 호(`../index.html`) 링크·가로 넘침 0
- 소스 검사: `index.html`에 `answer`·`explanation`·`answer_key` 없음, 전화번호·이메일·아이 개인정보 없음
- 스크린샷: `/workspace/downloads/junior-news-20261227-pc-top.png`, `junior-news-20261227-mobile-top.png`, `junior-news-20261227-mobile-review-result.png`, `junior-news-20261227-archive-pc-top.png`

### 2026-12-26 제360호 (헤드리스 Chromium)

실제 렌더링·동작을 헤드리스 Chromium(Playwright)으로 자동 점검했습니다. 스크립트는 `.tests/`에 있습니다.

| 검증 | 결과 |
|---|---|
| Worker 로직 (`worker/index.js`를 브라우저 ES 모듈로 불러 fetch를 가로채 확인) | **45 / 45 통과** |
| UI 렌더링·채점·제출·라이브 모드 (`index.html`, PC 1440 / 모바일 390 / 360) | **98 / 98 통과** |
| PC 1440px 가로 넘침 | 0px (전체 높이 약 10649px) |
| 모바일 390px 가로 넘침 | 0px (전체 높이 약 19226px) |
| 모바일 360px 가로 넘침 | 0px |
| JS·콘솔 오류 | 없음 |

Worker 테스트 항목(요약): QUIZZES q1~q5, 정답 5/5·부분 점수 4/5(wrong [2]), **클라이언트 점수 거짓 신고 무시(서버 재채점)**, 텔레그램 메시지 형식,
노션 9개 속성·값(`1번 ② · 2번 O · 3번 ① · 4번 ① · 5번 X`)·KST 완료 시각, HTML 이스케이프, 허용 출처 차단(403)·CORS 헤더, OPTIONS 204,
답안 누락(q5)·잘못된 보기(q4)·201자 서술형·빈 이름·태그 이름·모르는 날짜(400/413), 패스코드 401/200,
노션만 실패·텔레그램만 실패(200 partial), 둘 다 실패(502), Rate limit 9번째 429, 시크릿 누락 500, 없는 경로 404.

UI 테스트 항목(요약): 제호·날짜·호수, 상단 네비 9개(🎮 게임 정보 포함)·점프·활성 표시, 7개 분야 섹션·색 배지·SVG 인포그래픽,
PC 2단·모바일 1단 배치, 가로 넘침 0, 미응답 제출 안내,
🎮 게임 정보 카드 4개·배지 색·각 게임 소식 문구·안전 팁 3가지+SVG 3개·게임 상식(NPC/FPS)·게임 섹션 외부 URL/이미지/스크립트 0건·모바일 가로 스크롤 네비·게임 탭 점프·활성,
기본 이름 `정연`·직접 입력 `은지`(조사 "은지가"), 채점 5/5·3/5(wrong [2,4])와 문제별 정답/오답·해설 표시, 입력 잠금,
`시안 미리보기 모드` 문구와 **텔레그램 미리보기·payload JSON(q1~q5)** 표시, `다시 풀기` 초기화, 서술형 비움 2단계 확인,
`QUIZ_API_URL` 주입 시 실제 POST(헤더 `X-Passcode`·본문 JSON q1~q5) → 실패 → `다시 보내기` → 성공 표시.

다시 실행하려면(작업 폴더 기준):

```bash
LD_LIBRARY_PATH="$(cat /workspace/.browserlibs/libpath)" python3 .tests/run_worker_tests.py
LD_LIBRARY_PATH="$(cat /workspace/.browserlibs/libpath)" python3 .tests/run_ui_tests.py
```

로컬 미리보기(직접 눈으로 볼 때):

```bash
cd /workspace/work/junior-news-web
python3 -m http.server 8080 --bind 127.0.0.1
# 브라우저에서 http://127.0.0.1:8080/index.html
```

---

## 8. 아직 하지 않은 일 / 다음 단계

- [x] GitHub public 저장소 생성·첫 push·Pages 켜기 (1단계) — 2026-12-26 완료
- [ ] Cloudflare Worker 배포 + 시크릿 4~5개 등록 (2단계)
- [ ] 노션 DB 「주니어 오늘 신문 · 퀴즈 기록」 생성 + Integration 연결 + `NOTION_DB_ID` 등록 (3단계)
- [ ] `index.html`의 `QUIZ_API_URL` 채우고 재배포 → 실기기에서 정연이 계정/브라우저로 한 번 풀어 보기 (텔레그램 알림·노션 행 확인)
- [ ] 은지 님 GitHub Write 초대(또는 노션 「주니어 오늘 신문」 페이지 공유) → 공동 편집 시작
- [ ] 매일 아침 기사 갱신을 정기 작업(스케줄)으로 돌릴지 결정 (지금은 수동·에이전트 편집)
