/**
 * 주니어 오늘 신문 — 퀴즈 결과 수집 Cloudflare Worker
 * ────────────────────────────────────────────────────────────────
 * 역할
 *   POST /submit-quiz  →  답안 검증·재채점 → ① 텔레그램 즉시 알림, ② 노션 DB에 1건 기록
 *   GET  /             →  상태 확인(서비스 이름·경로 안내, 비밀 정보 없음)
 *   GET  /health       →  { ok: true }
 *
 * 보안 원칙
 *   · 비밀 값은 전부 Worker 시크릿(env)으로만 읽고, 응답·로그·코드 어디에도 남기지 않는다.
 *       TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, NOTION_TOKEN, NOTION_DB_ID
 *       (선택) SHARE_PASSCODE
 *   · CORS 허용 오리진 제한(env.ALLOWED_ORIGINS), 요청 크기 제한, 형식·길이 검증,
 *     IP별 요청 속도 제한, 점수는 클라이언트 값을 믿지 않고 서버에서 다시 채점한다.
 *
 * 배포 (자세한 내용은 ../README.md)
 *   cd worker && npx wrangler deploy
 *   npx wrangler secret put TELEGRAM_BOT_TOKEN   (아래 4~5개 시크릿 반복)
 *
 * ⚠ 기사·퀴즈를 새 날짜로 바꿀 때
 *   아래 QUIZZES에 새 날짜(quizId)와 정답을 반드시 함께 추가해야 한다.
 *   index.html의 답안과 여기의 answer가 다르면 점수가 다르게 계산된다.
 * ────────────────────────────────────────────────────────────────
 */

/* ── 오늘의 퀴즈 정답표 (서버 재채점용) ─────────────────────────── */
export const QUIZZES = {
  '2026-12-26': {
    issueNo: '제360호',
    dateLabel: '2026년 12월 26일 토요일',
    questions: [
      { id: 'q1', no: 1, type: 'choice', topic: '경제의 희소성', options: ['1', '2', '3'], answer: '2' },
      { id: 'q2', no: 2, type: 'ox', topic: '제임스 웹 우주망원경의 위치', options: ['O', 'X'], answer: 'O' },
      { id: 'q3', no: 3, type: 'choice', topic: '12월 26일 박싱 데이', options: ['1', '2', '3'], answer: '1' },
      { id: 'q4', no: 4, type: 'choice', topic: '1898년 라듐 발견 발표', options: ['1', '2', '3'], answer: '1' },
      { id: 'q5', no: 5, type: 'ox', topic: 'Bundle up!의 뜻', options: ['O', 'X'], answer: 'X' }
    ]
  }
};

/* 노션 DB에 만들어 둘 속성 이름 (README의 표와 똑같이) */
export const NOTION_COLUMNS = {
  name: '이름',          // 제목(Title)
  date: '날짜',          // 날짜(Date)  ─ 2026-12-26
  issue: '호수',         // 텍스트     ─ 제360호
  score: '점수',         // 숫자
  total: '총점',         // 숫자
  wrong: '틀린 문제',     // 텍스트
  answers: '선택 답안',   // 텍스트
  essay: '서술형 답변',   // 텍스트
  completedAt: '완료 시각' // 텍스트    ─ 2026-12-26 07:30 KST
};

const NOTION_VERSION = '2022-06-28';
const MAX_BODY_BYTES = 8192;
const MAX_NAME_CHARS = 12;
const MAX_ESSAY_CHARS = 200;
const TELEGRAM_TIMEOUT_MS = 9000;
const NOTION_TIMEOUT_MS = 9000;
const CIRCLED = { '1': '①', '2': '②', '3': '③', '4': '④', '5': '⑤' };

/* ── 요청 속도 제한 (IP당 5분에 8회, 전체 5분에 60회) ──────────────
 * Workers 인스턴스 메모리 기준의 가벼운 방어선이다. 인스턴스가 여러 개로
 * 늘어나면 제한이 느슨해질 수 있으니, 더 단단히 막고 싶으면 Cloudflare 대시보드의
 * Rate limiting 규칙(같은 경로, 같은 IP 기준)이나 KV/Durable Object를 함께 쓴다.
 * ─────────────────────────────────────────────────────────────── */
const RATE_WINDOW_MS = 5 * 60 * 1000;
const RATE_PER_IP = 8;
const RATE_GLOBAL = 60;
const rateBuckets = new Map();

function hitBucket(key, max, now) {
  const list = (rateBuckets.get(key) || []).filter(t => now - t < RATE_WINDOW_MS);
  if (list.length >= max) {
    rateBuckets.set(key, list);
    return false;
  }
  list.push(now);
  rateBuckets.set(key, list);
  return true;
}

function checkRateLimit(request, now = Date.now()) {
  if (rateBuckets.size > 400) {
    for (const [key, list] of rateBuckets) {
      if (!list.some(t => now - t < RATE_WINDOW_MS)) rateBuckets.delete(key);
    }
  }
  const ip = (request.headers.get('CF-Connecting-IP') || 'unknown').slice(0, 64);
  if (!hitBucket('__global__', RATE_GLOBAL, now)) return false;
  if (!hitBucket(`ip:${ip}`, RATE_PER_IP, now)) return false;
  return true;
}

/* ── 공통 도우미 ─────────────────────────────────────────────── */
function parseOrigins(env) {
  return String(env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
}

function corsHeaders(env, origin) {
  const allowed = parseOrigins(env);
  const base = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Passcode',
    'Access-Control-Max-Age': '86400'
  };
  if (allowed.includes('*')) return { 'Access-Control-Allow-Origin': '*', ...base };
  if (origin && allowed.includes(origin)) {
    return { 'Access-Control-Allow-Origin': origin, Vary: 'Origin', ...base };
  }
  return null;
}

function isOriginAllowed(env, origin) {
  if (!origin) return true; // 브라우저가 아닌 호출(curl 등)은 Origin 헤더가 없다
  const allowed = parseOrigins(env);
  return allowed.includes('*') || allowed.includes(origin);
}

function jsonResponse(data, status, cors) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...(cors || {})
    }
  });
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, ch => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  if (ea.length !== eb.length) return false;
  let diff = 0;
  for (let i = 0; i < ea.length; i++) diff |= ea[i] ^ eb[i];
  return diff === 0;
}

/* 받침 유무에 맞춰 '이/가'를 붙인다. 예) 정연 → 정연이, 은지 → 은지가 */
function subjectForm(name) {
  const ch = String(name).trim().slice(-1);
  const code = ch.charCodeAt(0);
  const hasBatchim = code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 !== 0;
  return name + (hasBatchim ? '이' : '가');
}

function answerLabel(question, value) {
  return question.type === 'choice' ? (CIRCLED[value] || value) : value;
}

function kstStamp(date = new Date()) {
  const d = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 16).replace('T', ' ') + ' KST';
}

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/* ── 입력 검증 ───────────────────────────────────────────────── */
/* 반환: { ok: true, clean } 또는 { ok: false, code, message } */
export function validatePayload(body) {
  if (!isPlainObject(body)) {
    return { ok: false, code: 'invalid_body', message: '요청 형식이 올바르지 않아요.' };
  }

  // 1) 퀴즈 날짜
  const quizId = typeof body.quizId === 'string' ? body.quizId.trim() : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(quizId)) {
    return { ok: false, code: 'invalid_quiz', message: '퀴즈 날짜(quizId)가 올바르지 않아요.' };
  }
  const quiz = QUIZZES[quizId];
  if (!quiz) {
    return { ok: false, code: 'unknown_quiz', message: '아직 서버에 등록되지 않은 퀴즈예요. 새 날짜의 정답을 Worker에 추가해 주세요.' };
  }

  // 2) 이름
  if (typeof body.student !== 'string') {
    return { ok: false, code: 'invalid_student', message: '이름을 적어 주세요.' };
  }
  const student = body.student.normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  if (!student || student.length > MAX_NAME_CHARS) {
    return { ok: false, code: 'invalid_student', message: '이름은 1~12글자로 적어 주세요.' };
  }
  if (!/^[\p{L}\p{N} ._-]+$/u.test(student)) {
    return { ok: false, code: 'invalid_student', message: '이름에는 한글·영문·숫자만 쓸 수 있어요.' };
  }

  // 3) 객관식·OX 답안 — 문제 id와 허용된 보기 값을 정확히 검사
  if (!isPlainObject(body.answers)) {
    return { ok: false, code: 'invalid_answers', message: '답안 형식이 올바르지 않아요.' };
  }
  const allowedIds = new Set(quiz.questions.map(q => q.id));
  const givenIds = Object.keys(body.answers);
  if (givenIds.length !== allowedIds.size || givenIds.some(id => !allowedIds.has(id))) {
    return { ok: false, code: 'invalid_answers', message: '문제 수와 답안이 맞지 않아요.' };
  }
  const answers = {};
  for (const q of quiz.questions) {
    const val = body.answers[q.id];
    if (typeof val !== 'string' || !q.options.includes(val)) {
      return { ok: false, code: 'invalid_answer_value', message: `${q.no}번 문제의 답안 값이 올바르지 않아요.` };
    }
    answers[q.id] = val;
  }

  // 4) 서술형 답변
  let essay = '';
  if (body.essay !== undefined && body.essay !== null) {
    if (typeof body.essay !== 'string') {
      return { ok: false, code: 'invalid_essay', message: '생각해 보기 답변 형식이 올바르지 않아요.' };
    }
    if (body.essay.length > 1000) {
      return { ok: false, code: 'essay_too_long', message: '생각해 보기는 200자까지 쓸 수 있어요.' };
    }
    essay = body.essay.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
    if (essay.length > MAX_ESSAY_CHARS) {
      return { ok: false, code: 'essay_too_long', message: '생각해 보기는 200자까지 쓸 수 있어요.' };
    }
  }

  // 5) 참고용 메타(클라이언트가 보낸 점수·틀린 문제는 신뢰하지 않는다)
  let elapsedSec = 0;
  if (typeof body.elapsedSec === 'number' && Number.isFinite(body.elapsedSec)) {
    elapsedSec = Math.min(86400, Math.max(0, Math.round(body.elapsedSec)));
  }

  return {
    ok: true,
    clean: { quizId, quiz, student, answers, essay, elapsedSec }
  };
}

/* ── 서버 재채점 ─────────────────────────────────────────────── */
export function gradeSubmission(clean, now = new Date()) {
  const { quizId, quiz, student, answers, essay, elapsedSec } = clean;
  const results = quiz.questions.map(q => {
    const mine = answers[q.id];
    return { question: q, mine, correct: mine === q.answer };
  });
  const score = results.filter(r => r.correct).length;
  const wrongQuestions = results.filter(r => !r.correct).map(r => r.question);

  const wrongText = wrongQuestions.length
    ? wrongQuestions.map(q => `${q.no}번 (${q.topic})`).join(', ')
    : '없음';
  const answersText = quiz.questions.map(q => `${q.no}번 ${answerLabel(q, answers[q.id])}`).join(' · ');

  return {
    quizId,
    issueNo: quiz.issueNo,
    dateLabel: quiz.dateLabel,
    student,
    answers,
    answersText,
    essay,
    score,
    total: quiz.questions.length,
    wrong: wrongQuestions.map(q => q.no),
    wrongText,
    elapsedSec,
    completedAtKst: kstStamp(now)
  };
}

/* ── 텔레그램 메시지 ─────────────────────────────────────────── */
/*
 * 예)
 * 📰 [주니어 오늘 신문] 정연이 퀴즈 완료!
 * 점수: 3/3점 ✅
 * 틀린 문제: 없음
 * 생각해 보기: "외출 후 30초 손 씻기"
 * 2026년 12월 26일 토요일 · 제360호
 */
export function telegramHtml(record) {
  const name = escapeHtml(subjectForm(record.student));
  const lines = [];
  lines.push(`📰 [주니어 오늘 신문] <b>${name}</b> 퀴즈 완료!`);
  lines.push(record.score === record.total
    ? `점수: ${record.score}/${record.total}점 ✅`
    : `점수: ${record.score}/${record.total}점`);
  lines.push(record.wrong.length
    ? `틀린 문제: ${escapeHtml(record.wrongText)}`
    : '틀린 문제: 없음');
  lines.push(`생각해 보기: "${escapeHtml(record.essay || '(비어 있음)')}"`);
  lines.push(escapeHtml(`${record.dateLabel} · ${record.issueNo}`));
  return lines.join('\n');
}

/* ── 노션 페이지 속성 ────────────────────────────────────────── */
function richText(content) {
  return { rich_text: [{ type: 'text', text: { content: String(content).slice(0, 1900) } }] };
}

export function buildNotionProperties(record) {
  const C = NOTION_COLUMNS;
  return {
    [C.name]: { title: [{ type: 'text', text: { content: record.student } }] },
    [C.date]: { date: { start: record.quizId } },
    [C.issue]: richText(record.issueNo),
    [C.score]: { number: record.score },
    [C.total]: { number: record.total },
    [C.wrong]: richText(record.wrongText),
    [C.answers]: richText(record.answersText),
    [C.essay]: richText(record.essay || '(비어 있음)'),
    [C.completedAt]: richText(record.completedAtKst)
  };
}

/* ── 외부 전송 ───────────────────────────────────────────────── */
async function postJson(url, headers, body, timeoutMs) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs)
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${String(text).slice(0, 300)}`);
  try { return text ? JSON.parse(text) : null; } catch (_) { return null; }
}

async function sendTelegram(env, record) {
  const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
  const data = await postJson(url, {}, {
    chat_id: String(env.TELEGRAM_CHAT_ID),
    text: telegramHtml(record),
    parse_mode: 'HTML',
    disable_web_page_preview: true
  }, TELEGRAM_TIMEOUT_MS);
  if (!data || data.ok !== true) throw new Error('telegram: 응답 ok=false');
  return true;
}

async function addNotionRow(env, record) {
  const data = await postJson('https://api.notion.com/v1/pages', {
    Authorization: `Bearer ${env.NOTION_TOKEN}`,
    'Notion-Version': NOTION_VERSION
  }, {
    parent: { database_id: env.NOTION_DB_ID },
    properties: buildNotionProperties(record)
  }, NOTION_TIMEOUT_MS);
  if (!data || !data.id) throw new Error('notion: 페이지 id 없음');
  return true;
}

function missingSecrets(env) {
  const need = ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID', 'NOTION_TOKEN', 'NOTION_DB_ID'];
  return need.filter(key => !env[key] || String(env[key]).trim() === '');
}

/* ── 요청 처리기 ─────────────────────────────────────────────── */
async function handleRequest(request, env) {
  const url = new URL(request.url);
  const origin = request.headers.get('Origin') || '';
  const path = url.pathname.replace(/\/+$/, '') || '/';

  // 1) CORS 사전 확인(OPTIONS)
  if (request.method === 'OPTIONS') {
    const cors = corsHeaders(env, origin);
    if (!cors) return jsonResponse({ ok: false, code: 'origin_not_allowed', message: '허용되지 않은 출처예요.' }, 403, null);
    return new Response(null, { status: 204, headers: { ...cors, 'Cache-Control': 'no-store' } });
  }

  // 2) 상태 확인
  if (request.method === 'GET' && path === '/health') {
    const cors = corsHeaders(env, origin) || {};
    return jsonResponse({ ok: true, service: 'junior-news-quiz', time: new Date().toISOString() }, 200, cors);
  }
  if (request.method === 'GET' && path === '/') {
    const cors = corsHeaders(env, origin) || {};
    return jsonResponse({ ok: true, service: 'junior-news-quiz', endpoints: { submitQuiz: 'POST /submit-quiz', health: 'GET /health' } }, 200, cors);
  }

  // 3) 퀴즈 제출
  if (request.method === 'POST' && path === '/submit-quiz') {
    const cors = corsHeaders(env, origin);
    if (!isOriginAllowed(env, origin)) {
      return jsonResponse({ ok: false, code: 'origin_not_allowed', message: '허용되지 않은 출처예요.' }, 403, null);
    }
    const baseCors = cors || {};

    // 3-1) 요청 크기 제한 (헤더 + 실제 본문 바이트)
    const declared = Number(request.headers.get('Content-Length') || 0);
    if (declared > MAX_BODY_BYTES) {
      return jsonResponse({ ok: false, code: 'body_too_large', message: '보낼 내용이 너무 커요.' }, 413, baseCors);
    }
    let raw = '';
    try { raw = await request.text(); } catch (_) { raw = ''; }
    if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
      return jsonResponse({ ok: false, code: 'body_too_large', message: '보낼 내용이 너무 커요.' }, 413, baseCors);
    }

    // 3-2) 속도 제한
    if (!checkRateLimit(request)) {
      return jsonResponse({ ok: false, code: 'rate_limited', message: '잠깐! 너무 빨리 보냈어요. 1~2분 뒤에 다시 시도해 주세요.' }, 429, baseCors);
    }

    // 3-3) JSON 파싱
    let body;
    try { body = JSON.parse(raw); } catch (_) {
      return jsonResponse({ ok: false, code: 'invalid_json', message: '요청 JSON을 읽지 못했어요.' }, 400, baseCors);
    }

    // 3-4) 간단한 공유 패스코드(선택) — SHARE_PASSCODE 시크릿을 설정했을 때만 작동
    if (env.SHARE_PASSCODE && String(env.SHARE_PASSCODE).length > 0) {
      const given = request.headers.get('X-Passcode') || (isPlainObject(body) && typeof body.passcode === 'string' ? body.passcode : '');
      if (!safeEqual(given, String(env.SHARE_PASSCODE))) {
        return jsonResponse({ ok: false, code: 'unauthorized_passcode', message: '공유 코드가 달라서 보낼 수 없어요.' }, 401, baseCors);
      }
    }

    // 3-5) 형식·길이 검증
    const checked = validatePayload(body);
    if (!checked.ok) {
      return jsonResponse({ ok: false, code: checked.code, message: checked.message }, 400, baseCors);
    }

    // 3-6) 서버 설정 확인
    const missing = missingSecrets(env);
    if (missing.length) {
      console.warn('[junior-news-quiz] 시크릿이 빠져 있어요:', missing.join(', '));
      return jsonResponse({ ok: false, code: 'server_not_configured', message: '아직 서버 설정이 끝나지 않았어요.' }, 500, baseCors);
    }

    // 3-7) 서버 재채점 (클라이언트가 보낸 score·wrong은 사용하지 않음)
    const record = gradeSubmission(checked.clean, new Date());

    // 3-8) 텔레그램 + 노션에 동시에 전송
    const [tgResult, notionResult] = await Promise.allSettled([
      sendTelegram(env, record),
      addNotionRow(env, record)
    ]);
    const delivered = {
      telegram: tgResult.status === 'fulfilled',
      notion: notionResult.status === 'fulfilled'
    };
    if (tgResult.status === 'rejected') console.error('[junior-news-quiz] telegram 실패:', String(tgResult.reason && tgResult.reason.message || tgResult.reason));
    if (notionResult.status === 'rejected') console.error('[junior-news-quiz] notion 실패:', String(notionResult.reason && notionResult.reason.message || notionResult.reason));

    const summary = {
      ok: true,
      student: record.student,
      score: record.score,
      total: record.total,
      wrong: record.wrong,
      delivered
    };

    if (!delivered.telegram && !delivered.notion) {
      return jsonResponse({
        ...summary,
        ok: false,
        code: 'delivery_failed',
        message: '전송에 실패했어요. 잠시 뒤 다시 보내 주세요.'
      }, 502, baseCors);
    }
    if (!delivered.telegram || !delivered.notion) {
      return jsonResponse({
        ...summary,
        partial: true,
        message: delivered.telegram ? '텔레그램에는 갔지만 노션 기록에는 실패했어요.' : '노션에는 기록했지만 텔레그램 알림에는 실패했어요.'
      }, 200, baseCors);
    }
    return jsonResponse(summary, 200, baseCors);
  }

  // 4) 그 밖의 경로
  const cors = corsHeaders(env, origin) || {};
  return jsonResponse({ ok: false, code: 'not_found', message: '없는 경로예요.' }, 404, cors);
}

export default {
  async fetch(request, env, ctx) {
    try {
      return await handleRequest(request, env);
    } catch (err) {
      console.error('[junior-news-quiz] 처리 중 오류:', String(err && err.message || err));
      return jsonResponse({ ok: false, code: 'internal_error', message: '서버에서 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요.' }, 500, null);
    }
  }
};
