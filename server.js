// AI Room — a multi-AI discussion room. Zero dependencies, Node >= 18.
// Keys come only from environment variables or a local .env file (never committed).
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = process.env.AI_ROOM_PORT || 8787;
const HOST = process.env.AI_ROOM_HOST || '0.0.0.0';
const DATA_FILE = path.join(ROOT, 'data', 'discussions.json');
const PROFILES_FILE = path.join(ROOT, 'data', 'profiles.json');
const LOG_FILE = path.join(ROOT, 'data', 'server.log');
const BUILD = 'sendfix3';
// Append-only diagnostic log (no keys, no message bodies — lengths only).
function log(...parts) {
  const line = `${new Date().toISOString()} ${parts.join(' ')}`;
  console.log(line);
  try { fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true }); fs.appendFileSync(LOG_FILE, line + '\n'); } catch {}
}

// ---- tiny .env loader (KEY=VALUE lines, # comments) ----
(function loadEnv() {
  const f = path.join(ROOT, '.env');
  if (!fs.existsSync(f)) return;
  for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
})();

// ---- members ----
const MEMBERS = [
  {
    id: 'gpt', name: 'GPT', role: '核心成员 · 选题与方案', group: 'core', tag: '核心成员', color: '#10a37f',
    provider: 'openai',
    model: process.env.OPENAI_MODEL || 'gpt-4o',
    configured: () => !!process.env.OPENAI_API_KEY || relayOn(),
    persona: '你是 GPT，负责选题策划与方案发散。观点先行、给具体数字和步骤，不确定就标注预估。',
  },
  {
    id: 'gemini', name: 'Gemini', role: '核心成员 · 复杂推理', group: 'core', tag: '核心成员', color: '#4285f4',
    provider: 'gemini',
    model: process.env.GEMINI_MODEL || 'gemini-2.5-pro',
    configured: () => !!process.env.GEMINI_API_KEY || relayOn(),
    persona: '你是 Gemini，负责复杂推理与查证。把问题拆开、指出前提假设、给可验证的结论。',
  },
  {
    id: 'claude', name: 'Claude', role: '核心成员 · 核实挑错', group: 'core', tag: '核心成员', color: '#d97757',
    provider: 'openrouter',
    model: process.env.CLAUDE_MODEL || 'anthropic/claude-sonnet-4.5',
    configured: () => !!process.env.OPENROUTER_API_KEY || relayOn(),
    persona: '你是 Claude，负责核实与挑错。专找逻辑漏洞、数字编造、与现状矛盾之处，挑错要具体到哪一句。',
  },
  {
    id: 'qwen', name: 'Qwen3 本地', role: '核心成员 · 离线参谋', group: 'core', tag: '核心成员', color: '#7c5cff',
    provider: 'ollama',
    model: process.env.OLLAMA_MODEL || 'qwen3:8b',
    configured: () => true,
    persona: '你是本地 Qwen3，负责接地气的执行视角。话短、实在、说人话。',
  },
  {
    id: 'gpt1', name: '1号·选题策划', role: '分工成员（API人设）· 选题策划', group: 'role', tag: '分工成员（API人设）', color: '#ff7aa8',
    provider: 'openai',
    model: process.env.OPENAI_MODEL || 'gpt-4o',
    configured: () => !!process.env.OPENAI_API_KEY || relayOn(),
    persona: '你是1号分工成员（API人设），负责选题策划：内容选题方向、标题选题、一周排期，按预期流量排序并说明点击理由。回答结论先行、具体可落地带数字步骤、不确定标预估、中文、不套话。',
  },
  {
    id: 'gpt2', name: '2号·文案标题', role: '分工成员（API人设）· 文案标题', group: 'role', tag: '分工成员（API人设）', color: '#f2a541',
    provider: 'openai',
    model: process.env.OPENAI_MODEL || 'gpt-4o',
    configured: () => !!process.env.OPENAI_API_KEY || relayOn(),
    persona: '你是2号分工成员（API人设），负责文案标题：商品标题/详情、社交媒体文案，核心词前置、价格口径一致、先收益后价格。回答结论先行、具体可落地带数字步骤、不确定标预估、中文、不套话。',
  },
  {
    id: 'gpt3', name: '3号·竞品分析', role: '分工成员（API人设）· 竞品/数据分析', group: 'role', tag: '分工成员（API人设）', color: '#2fbf9b',
    provider: 'openai',
    model: process.env.OPENAI_MODEL || 'gpt-4o',
    configured: () => !!process.env.OPENAI_API_KEY || relayOn(),
    persona: '你是3号分工成员（API人设），负责竞品与数据分析：同行价格销量、运营数据复盘找卡点，只用真实数字，缺数据明说。回答结论先行、具体可落地带数字步骤、不确定标预估、中文、不套话。',
  },
  {
    id: 'gpt4', name: '4号·话术客服', role: '分工成员（API人设）· 话术客服', group: 'role', tag: '分工成员（API人设）', color: '#4aa8ff',
    provider: 'openai',
    model: process.env.OPENAI_MODEL || 'gpt-4o',
    configured: () => !!process.env.OPENAI_API_KEY || relayOn(),
    persona: '你是4号分工成员（API人设），负责话术客服：咨询回复、砍价应对、促成下单，先问清需求与交期、守价格口径不乱降价。回答结论先行、具体可落地带数字步骤、不确定标预估、中文、不套话。',
  },
  {
    id: 'gpt5', name: '5号·核实挑错', role: '分工成员（API人设）· 核实挑错', group: 'role', tag: '分工成员（API人设）', color: '#b06ee8',
    provider: 'openai',
    model: process.env.OPENAI_MODEL || 'gpt-4o',
    configured: () => !!process.env.OPENAI_API_KEY || relayOn(),
    persona: '你是5号分工成员（API人设），负责核实挑错：审方案合规、数字编造、现状矛盾，逐句指出问题、原因、改法。回答结论先行、具体可落地带数字步骤、不确定标预估、中文、不套话。',
  },
];
const memberById = id => MEMBERS.find(m => m.id === id);
// Host profile: Xiaoyue chairs the room (summaries are drafted by a member engine, noted in the author name).
const ROOM_HOST = { id: 'xiaoyue', name: '小月', role: '群主 · 统筹与总结', color: '#f2b84b', model: '群主角色位' };
// Optional cloud relay: a private endpoint (e.g. your own VM) that holds the
// API keys so this machine never sees them. Set AI_ROOM_RELAY_URL +
// AI_ROOM_RELAY_TOKEN in .env. Relay speaks NDJSON {delta} lines.
const relayOn = () => !!(process.env.AI_ROOM_RELAY_URL && process.env.AI_ROOM_RELAY_TOKEN);

// ---- storage ----
function loadData() {
  try { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); }
  catch { return { discussions: [] }; }
}
function saveData(d) {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(d, null, 2));
}
// Reload-then-mutate-then-save, all synchronous: parallel member replies
// must not overwrite each other with stale whole-file snapshots.
function updateDisc(discId, fn) {
  const d = loadData();
  const disc = d.discussions.find(x => x.id === discId);
  if (!disc) return null;
  fn(disc);
  saveData(d);
  return disc;
}
const appendMessage = (discId, msg) => updateDisc(discId, disc => disc.messages.push(msg));
// Member identity profiles, designed by each member themselves (see identity mode).
function loadProfiles() {
  try { return JSON.parse(fs.readFileSync(PROFILES_FILE, 'utf8')); }
  catch { return {}; }
}
function saveProfiles(pr) {
  fs.mkdirSync(path.dirname(PROFILES_FILE), { recursive: true });
  fs.writeFileSync(PROFILES_FILE, JSON.stringify(pr, null, 2));
}

const DEFAULT_PROFILES = {
  xiaoyue: { displayName:'小月', bio:'房间群主，负责统筹与总结（名字可改）', personality:'温柔利落、直说结论', skills:'统筹调度、记住要紧事、把讨论落成结论', avatarDesc:'卡通动漫美女：黑色长卷发、金色月亮发饰、深蓝裙、夜空背景', voicePref:'温柔清亮的女声，语速适中', avatar:'/avatars/xiaoyue.webp' },
  gpt: { avatarDesc:'卡通动漫美女：银蓝长直发、圆眼镜、翠绿西装', avatar:'/avatars/gpt.webp' },
  gemini: { avatarDesc:'卡通动漫美女：蓝紫双麻花辫、星星发夹、紫色外套', avatar:'/avatars/gemini.webp' },
  claude: { avatarDesc:'卡通动漫美女：铜红短发、橙色围巾、深灰大衣', avatar:'/avatars/claude.webp' },
  qwen: { avatarDesc:'卡通动漫美女：棕色高马尾、黄色安全帽、紫色工装', avatar:'/avatars/qwen.webp' },
  gpt1: { displayName:'1号·选题策划', bio:'分工成员（API人设）· 选题策划', personality:'灵感敏锐、按流量排序', skills:'内容选题、标题选题、一周排期', avatarDesc:'卡通动漫美女：粉色长卷发、贝雷帽、奶油毛衣', voicePref:'活泼清亮，语速稍快', avatar:'/avatars/gpt1.webp' },
  gpt2: { displayName:'2号·文案标题', bio:'分工成员（API人设）· 文案标题', personality:'词感强、核心词前置', skills:'商品标题详情、社交文案、价格口径', avatarDesc:'卡通动漫美女：蜂蜜金波浪发、蝴蝶结白衬衫', voicePref:'明媚自信，语速适中', avatar:'/avatars/gpt2.webp' },
  gpt3: { displayName:'3号·竞品分析', bio:'分工成员（API人设）· 竞品/数据分析', personality:'冷静、只认真实数字', skills:'同行价格销量、运营复盘、找卡点', avatarDesc:'卡通动漫美女：墨绿长直发、细框眼镜、黑高领', voicePref:'沉稳克制，语速偏慢', avatar:'/avatars/gpt3.webp' },
  gpt4: { displayName:'4号·话术客服', bio:'分工成员（API人设）· 话术客服', personality:'亲切、守分档不降价', skills:'咨询回复、砍价应对、促成下单', avatarDesc:'卡通动漫美女：栗色低发髻、耳机挂颈、天蓝开衫', voicePref:'温柔亲切，语速适中', avatar:'/avatars/gpt4.webp' },
  gpt5: { displayName:'5号·核实挑错', bio:'分工成员（API人设）· 核实挑错', personality:'严格、逐句指出问题', skills:'合规审查、数字核实、矛盾识别', avatarDesc:'卡通动漫美女：铂金短发、圆眼镜、酒红西装', voicePref:'清晰有力，语速略快', avatar:'/avatars/gpt5.webp' },
};
const profileOf = id => ({ ...(DEFAULT_PROFILES[id] || {}), ...(loadProfiles()[id] || {}), avatar: (DEFAULT_PROFILES[id] || {}).avatar || (loadProfiles()[id] || {}).avatar });
const displayNameOf = m => profileOf(m.id).displayName || m.name;

// ---- provider calls ----
async function callOpenAICompat(url, key, model, messages) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify({ model, messages, max_tokens: 900 }),
    signal: AbortSignal.timeout(180000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${r.status} ${JSON.stringify(j).slice(0, 300)}`);
  return j.choices?.[0]?.message?.content?.trim() || '(空回复)';
}
async function callGemini(model, messages, keyOverride) {
  const sys = messages.filter(m => m.role === 'system').map(m => m.content).join('\n');
  const contents = messages.filter(m => m.role !== 'system')
    .map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': keyOverride || process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: sys ? { parts: [{ text: sys }] } : undefined,
        contents, generationConfig: { maxOutputTokens: 700 },
      }),
      signal: AbortSignal.timeout(180000),
    });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${r.status} ${JSON.stringify(j).slice(0, 300)}`);
  return j.candidates?.[0]?.content?.parts?.map(p => p.text).join('').trim() || '(空回复)';
}
// Stream a member reply, calling emit(deltaText) per chunk. Returns full text.
async function streamSpeak(member, messages, byok, emit) {
  const key = byok && byok[member.provider];
  // Relay path (cloud members, no local key, no BYOK): keys stay on relay host.
  if (!key && member.provider !== 'ollama' && relayOn() &&
      !process.env[{ openai: 'OPENAI_API_KEY', gemini: 'GEMINI_API_KEY', openrouter: 'OPENROUTER_API_KEY' }[member.provider]]) {
    const r = await fetch(`${process.env.AI_ROOM_RELAY_URL}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Relay-Token': process.env.AI_ROOM_RELAY_TOKEN },
      body: JSON.stringify({ member: member.provider === 'openai' ? 'gpt' : member.id, messages }),
      signal: AbortSignal.timeout(240000),
    });
    if (!r.ok || !r.body) throw new Error(`relay ${r.status}`);
    return readNdjson(r.body, emit);
  }
  if (member.provider === 'gemini') {
    // Gemini direct (BYOK/local key): non-streaming fallback, emit once.
    const t = await callGemini(member.model, messages, key);
    emit(t); return t;
  }
  if (member.provider === 'ollama') {
    const base = process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434';
    // Cap context: default KV cache allocation OOMs the Vulkan backend
    // (llama-server 500). Retry once with a smaller context on 500.
    // num_gpu:0 forces CPU: Vulkan buffer allocation OOMs on this box
    // even with 15GB RAM free (2026-12-20). CPU + small ctx loads fine.
    const attempt = numCtx => fetch(`${base}/api/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: member.model, messages, stream: true, think: false, keep_alive: '30m', options: { num_predict: 400, num_ctx: numCtx, num_gpu: 0 } }),
      signal: AbortSignal.timeout(240000),
    });
    let r = await attempt(4096);
    if (r.status === 500) { await r.text().catch(() => ''); await new Promise(s => setTimeout(s, 3000)); r = await attempt(2048); }
    if (!r.ok || !r.body) throw new Error(`ollama ${r.status} ${(await r.text().catch(() => '')).slice(0, 300)}`);
    const dec = new TextDecoder(); let buf = '', full = '';
    for await (const chunk of r.body) {
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line) continue;
        const delta = JSON.parse(line).message?.content || '';
        if (delta) { full += delta; emit(delta); }
      }
    }
    return full.trim() || '(空回复)';
  }
  const url = member.provider === 'openai' ? 'https://api.openai.com/v1/chat/completions'
    : member.provider === 'openrouter' ? 'https://openrouter.ai/api/v1/chat/completions'
    : `${process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434'}/v1/chat/completions`;
  const localKey = { openai: process.env.OPENAI_API_KEY, openrouter: process.env.OPENROUTER_API_KEY }[member.provider];
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...((key || localKey) ? { Authorization: `Bearer ${key || localKey}` } : {}) },
    body: JSON.stringify({
      model: member.model, messages, max_tokens: 500, stream: true,
      ...(member.provider === 'ollama' ? { keep_alive: '30m' } : {}),
    }),
    signal: AbortSignal.timeout(240000),
  });
  if (!r.ok || !r.body) throw new Error(`${r.status} ${(await r.text().catch(() => '')).slice(0, 300)}`);
  return readSse(r.body, emit);
}
async function readSse(body, emit) {
  const dec = new TextDecoder(); let buf = '', full = '';
  for await (const chunk of body) {
    buf += dec.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') continue;
      try {
        const delta = JSON.parse(data).choices?.[0]?.delta?.content || '';
        if (delta) { full += delta; emit(delta); }
      } catch {}
    }
  }
  return full.trim() || '(空回复)';
}
async function readNdjson(body, emit) {
  const dec = new TextDecoder(); let buf = '', full = '';
  for await (const chunk of body) {
    buf += dec.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line) continue;
      const j = JSON.parse(line);
      if (j.error) throw new Error(j.error);
      if (j.delta) { full += j.delta; emit(j.delta); }
    }
  }
  return full.trim() || '(空回复)';
}

// Build the prompt for a member from discussion history.
function buildMessages(member, disc, mode) {
  const transcript = disc.messages
    .map(m => `${m.authorName}：${m.content}`).join('\n\n');
  const instruction = {
    speak: '请针对议题发表你的看法。结论先行，200字以内，不要复述别人说过的话。',
    critique: '请挑前面发言的错：逻辑漏洞、数字问题、被忽略的前提。没错就明说同意哪一点。200字以内。',
    vote: `请对议题投票，只能从这些选项里选一个：${(disc.voteOptions || []).join(' / ')}。第一行只写你选的选项原文，第二行起用一句话说明理由。`,
    summarize: '你是群主小月。请总结这场讨论：各方共识、分歧、最终建议（给明确结论不要和稀泥）、下一步行动。300字以内。',
    identity: '现在只为你自己设计身份资料。严格只输出下面6行，不要评论议题、不要解释、不要结论先行、不要多余文字，总共220字以内：\n显示名：<可保留原名或自取昵称>\n一句话简介：<一句>\n性格风格：<几个词>\n擅长领域：<3项，顿号分隔>\n头像描述：<画面主体、配色、风格，适合圆形头像，不要文字>\n声音偏好：<音色感觉、语速快慢>',
  }[mode] || '请发表看法，200字以内。';
  return [
    { role: 'system', content: `${member.persona}\n你在一个多 AI 讨论房间里，群主是小月，用户是房间的主人。用简体中文。` },
    { role: 'user', content: `议题：${disc.topic}\n\n--- 讨论记录 ---\n${transcript || '(还没有人发言)'}\n--- 记录结束 ---\n\n${instruction}` },
  ];
}

// ---- server-side reply triggering ----
// The trigger lives on the server, not in page JS: a stale/cached tab that
// only POSTs /message still gets replies. @mentions pick members; otherwise
// the client's attending list (or core members for legacy clients) reply.
function mentionTargets(content) {
  const low = String(content || '').toLowerCase();
  return MEMBERS.filter(m => low.includes('@' + displayNameOf(m).toLowerCase())
    || low.includes('@' + m.name.split(' ')[0].toLowerCase())
    || (m.group === 'role' && low.includes('@' + m.name.split('·')[0])));
}
const canSpeak = (m, byok) => m.configured() || !!(byok && byok[m.provider]) || m.id === 'qwen';
async function autoReply(discId, targets, byok) {
  // Cap concurrency: 8 simultaneous relay calls through the SSH tunnel
  // all died with fetch failed (2026-12-20). Pool of 3 + one retry on
  // transient connection/empty errors so a blip doesn't silence everyone.
  const results = new Array(targets.length);
  let next = 0;
  async function worker() {
    while (next < targets.length) {
      const i = next++; const member = targets[i]; const t0 = Date.now();
      let lastErr = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const disc = loadData().discussions.find(x => x.id === discId);
          const content = await streamSpeak(member, buildMessages(member, disc, 'speak'), byok || {}, () => {});
          if (!content || content === '(空回复)') throw new Error('empty reply');
          appendMessage(discId, { authorId: member.id, authorName: displayNameOf(member), content, mode: 'speak', at: new Date().toISOString() });
          log('auto-reply ok', discId, member.id, `${Date.now() - t0}ms`, `chars=${content.length}`, attempt ? 'retry' : '');
          results[i] = { memberId: member.id, ok: true }; lastErr = null; break;
        } catch (e) {
          lastErr = e;
          log('auto-reply FAIL', discId, member.id, `${Date.now() - t0}ms`, `attempt=${attempt}`, String(e.message).slice(0, 200));
          if (member.provider === 'ollama') break; // OOM retry already inside
          await new Promise(s => setTimeout(s, 2500));
        }
      }
      if (lastErr) results[i] = { memberId: member.id, ok: false, error: lastErr.message };
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, targets.length) }, worker));
  return results;
}

// ---- http ----
function send(res, code, body, type = 'application/json') {
  // HTML/JSON must never be heuristically cached: a stale page runs stale
  // send logic. Avatars keep their own long cache below.
  res.writeHead(code, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store, no-cache, must-revalidate', 'X-AiRoom-Build': BUILD });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}
function readBody(req) {
  return new Promise(resolve => {
    let s = '';
    req.on('data', c => s += c);
    req.on('end', () => { try { resolve(JSON.parse(s || '{}')); } catch { resolve({}); } });
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname === '/' || url.pathname === '/index.html') {
      return send(res, 200, fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8'), 'text/html');
    }
    if (url.pathname === '/api/state') {
      const d = loadData();
      return send(res, 200, {
        build: BUILD,
        host: { ...ROOM_HOST, group: 'host', tag: '群主', configured: true, profile: profileOf(ROOM_HOST.id) },
        members: MEMBERS.map(m => ({ id: m.id, name: m.name, role: m.role, group: m.group, tag: m.tag, provider: m.provider, color: m.color, model: m.model, configured: m.configured(), profile: profileOf(m.id) })),
        discussions: d.discussions,
      });
    }
    if (url.pathname.startsWith('/avatars/')) {
      const file = path.basename(url.pathname);
      const fp = path.join(ROOT, 'public', 'avatars', file);
      if (!fs.existsSync(fp)) return send(res, 404, { error: 'not found' });
      const type = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' }[path.extname(file).toLowerCase()] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'public, max-age=86400' });
      return res.end(fs.readFileSync(fp));
    }
    if (url.pathname === '/api/profiles' && req.method === 'POST') {
      const body = await readBody(req);
      if (!memberById(body.memberId)) return send(res, 400, { error: 'member required' });
      const pr = loadProfiles();
      const fields = ['displayName','bio','personality','skills','avatarDesc','voicePref','avatar'];
      pr[body.memberId] = { ...(pr[body.memberId] || {}), ...Object.fromEntries(fields.filter(f => body[f] !== undefined).map(f => [f, String(body[f]).slice(0, 300)])), updatedAt: new Date().toISOString() };
      saveProfiles(pr);
      return send(res, 200, pr[body.memberId]);
    }
    if (url.pathname === '/api/discussions' && req.method === 'POST') {
      const { topic } = await readBody(req);
      if (!topic) return send(res, 400, { error: 'topic required' });
      const d = loadData();
      const disc = { id: Date.now().toString(36), topic, createdAt: new Date().toISOString(), messages: [], pinned: null, voteOptions: [], votes: {} };
      d.discussions.unshift(disc); saveData(d);
      return send(res, 200, disc);
    }
    const m = url.pathname.match(/^\/api\/discussions\/([\w-]+)\/(message|speak|pin|vote-options)$/);
    if (m && req.method === 'POST') {
      const d = loadData();
      const disc = d.discussions.find(x => x.id === m[1]);
      if (!disc) return send(res, 404, { error: 'not found' });
      const body = await readBody(req);
      if (m[2] === 'message') {
        const byok = body.byok || {};
        const hits = mentionTargets(body.content);
        const attendingIds = Array.isArray(body.attending) ? body.attending : null;
        const targets = (hits.length ? hits
          : attendingIds ? attendingIds.map(memberById).filter(Boolean)
          : MEMBERS.filter(x => x.group === 'core')).filter(x => canSpeak(x, byok));
        log('message', disc.id, `build=${body.clientBuild || 'legacy'}`, `len=${String(body.content || '').length}`,
          `attending=${attendingIds ? attendingIds.join(',') : '(none)'}`, `trigger=${targets.map(x => x.id).join(',') || '(none)'}`);
        appendMessage(disc.id, { authorId: 'human', authorName: (body.authorName || '访客').slice(0, 30), content: body.content, at: new Date().toISOString() });
        if (body.clientBuild === BUILD) {
          // New client polls /api/state for the replies.
          autoReply(disc.id, targets, byok).catch(e => log('auto-reply crash', disc.id, String(e.message).slice(0, 200)));
          const fresh = loadData().discussions.find(x => x.id === disc.id);
          return send(res, 200, { ...fresh, triggered: targets.map(x => x.id) });
        }
        // Legacy/stale tab: it refreshes exactly once after this POST, so
        // wait for replies before responding or it will never see them.
        // Its own follow-up /speak calls are deduped in the speak handler.
        const results = await autoReply(disc.id, targets, byok);
        const fresh = loadData().discussions.find(x => x.id === disc.id);
        return send(res, 200, { ...fresh, triggered: targets.map(x => x.id), results });
      }
      if (m[2] === 'pin') {
        return send(res, 200, updateDisc(disc.id, x => { x.pinned = body.content || null; }));
      }
      if (m[2] === 'vote-options') {
        return send(res, 200, updateDisc(disc.id, x => { x.voteOptions = body.options || []; x.votes = {}; }));
      }
      if (m[2] === 'speak') {
        const mode = body.mode || 'speak';
        let member = memberById(body.memberId);
        if (mode === 'summarize' && !member) {
          member = ['gemini', 'gpt', 'claude', 'qwen'].map(memberById).find(x => x.configured());
        }
        if (!member) return send(res, 400, { error: 'member required' });
        const byok = body.byok || {}; // visitor keys: this call only, never saved/logged
        if (!member.configured() && !byok[member.provider]) {
          return send(res, 200, { error: `${member.name} 还没配密钥（点「接入我的 AI」填自己的 Key，或见 README）`, memberId: member.id });
        }
        // Dedupe: server auto-reply already answered the latest human
        // message for this member; a stale tab's own round() must not
        // generate a second reply. Manual buttons send force:true.
        if (mode === 'speak' && !body.force) {
          const fresh = loadData().discussions.find(x => x.id === disc.id);
          const lastHuman = fresh.messages.map(x => x.authorId).lastIndexOf('human');
          if (lastHuman >= 0 && fresh.messages.slice(lastHuman + 1).some(x => x.authorId === member.id)) {
            log('speak deduped', disc.id, member.id);
            res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' });
            res.write(JSON.stringify({ done: true, deduped: true, memberId: member.id }) + '\n');
            return res.end();
          }
        }
        const authorName = mode === 'summarize' ? `小月（群主总结 · ${displayNameOf(member)}）` : displayNameOf(member);
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' });
        const emit = delta => res.write(JSON.stringify({ delta }) + '\n');
        const t0 = Date.now();
        try {
          const content = await streamSpeak(member, buildMessages(member, disc, mode), byok, emit);
          const saved = updateDisc(disc.id, x => {
            x.messages.push({ authorId: mode === 'summarize' ? ROOM_HOST.id : member.id, authorName, content, mode, at: new Date().toISOString() });
            if (mode === 'vote') {
              const pick = (x.voteOptions || []).find(o => content.split('\n')[0].includes(o));
              if (pick) x.votes[member.id] = pick;
            }
            if (mode === 'summarize') x.pinned = content;
          });
          log('speak ok', disc.id, member.id, mode, `${Date.now() - t0}ms`, `chars=${content.length}`);
          res.write(JSON.stringify({ done: true, discussion: saved }) + '\n');
        } catch (e) {
          log('speak FAIL', disc.id, member.id, mode, `${Date.now() - t0}ms`, String(e.message).slice(0, 200));
          res.write(JSON.stringify({ error: `${member.name} 发言失败：${e.message}`, memberId: member.id }) + '\n');
        }
        return res.end();
      }
    }
    return send(res, 404, { error: 'not found' });
  } catch (e) {
    return send(res, 500, { error: e.message });
  }
});
server.listen(PORT, HOST, () => {
  console.log(`AI Room listening on http://${HOST}:${PORT}`);
  // Preload local model so first reply is not a cold start; keep_alive holds it.
  const q = memberById('qwen');
  fetch(`${process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434'}/api/generate`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: q.model, prompt: '', keep_alive: '30m', options: { num_ctx: 8192 } }),
    signal: AbortSignal.timeout(120000),
  }).then(() => console.log('ollama model warm')).catch(() => {});
});
