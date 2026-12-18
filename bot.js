// QQ Bot 网关客户端（Node，跑在 Render nova 服务）
const WebSocket = require('ws');

const APPID = "1906734963";
const SECRET = "ZsCXsEaxLj8XxNoGiBe8d8eAhJvYBpU9";
const WORKER_CMD = "https://nova.lovess.eu.cc/qq/cmd";
const WORKER_STATUS = "https://nova.lovess.eu.cc/qq/status";
const API_KEY = "83084db6db5b150292db73f0b8ffdca4e59b14dfd7db0e9f";

let ACCESS_TOKEN = "", TOKEN_EXP = 0;
let SEQ = null, SESSION_ID = "", WS_STATE = "none";
let WS = null, HB = 41250, HB_TIMER = null, HB_COUNT = 0, ERRS = "";

async function report(st, extra) {
  try {
    await fetch(WORKER_STATUS, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Api-Key": API_KEY },
      body: JSON.stringify({ st, t: Date.now(), seq: SEQ, session: SESSION_ID, hbc: HB_COUNT, ws: WS_STATE, extra: extra || "" }),
    });
  } catch (e) { /* ignore */ }
}

async function getToken(force) {
  if (!force && ACCESS_TOKEN && Date.now() < TOKEN_EXP - 120000) return ACCESS_TOKEN;
  const r = await fetch("https://bots.qq.com/app/getAppAccessToken", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ appId: APPID, clientSecret: SECRET }),
  });
  const j = await r.json();
  ACCESS_TOKEN = j.access_token;
  TOKEN_EXP = Date.now() + (j.expires_in || 7000) * 1000;
  return ACCESS_TOKEN;
}

async function runCmd(cmd, openid) {
  try {
    const r = await fetch(WORKER_CMD, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Api-Key": API_KEY },
      body: JSON.stringify({ cmd, user_openid: openid }),
    });
    const j = await r.json().catch(() => ({ msg: "worker err " + r.status }));
    return String(j.msg || JSON.stringify(j)).slice(0, 1800);
  } catch (e) {
    return "命令服务异常: " + e;
  }
}

async function reply(channel, openid, msgId, content) {
  try {
    const tok = await getToken();
    const url = channel === "group"
      ? `https://api.sgroup.qq.com/v2/groups/${openid}/messages`
      : `https://api.sgroup.qq.com/v2/users/${openid}/messages`;
    const r = await fetch(url, {
      method: "POST",
      headers: { "Authorization": "QQBot " + tok, "Content-Type": "application/json" },
      body: JSON.stringify({ msg_type: 0, msg_id: msgId, content }),
    });
    if (!r.ok) report("reply_fail", r.status + ":" + (await r.text()).slice(0, 120));
  } catch (e) {
    report("reply_err", String(e));
  }
}

function handle(ev) {
  const t = ev.t;
  if (t === "READY") {
    SESSION_ID = ev.d.session_id;
    report("ready", String(ev.d.user.username));
    return;
  }
  if (t === "C2C_MESSAGE_CREATE") {
    const d = ev.d, author = d.author?.id || "", text = (d.content || "").trim();
    report("c2c", author + "|" + text.slice(0, 40));
    if (text.startsWith("/")) {
      runCmd(text, author).then(res => reply("c2c", author, d.id, res));
    }
    return;
  }
  if (t === "GROUP_AT_MESSAGE_CREATE") {
    const d = ev.d, author = d.author?.id || "";
    const text = (d.content || "").replace(/<@!?\d+>/g, "").trim();
    report("group", author + "|" + text.slice(0, 40));
    if (text.startsWith("/")) {
      runCmd(text, author).then(res => reply("group", d.group_openid, d.id, res));
    }
  }
}

function connect() {
  let ws;
  try { ws = new WebSocket("wss://api.sgroup.qq.com/websocket"); }
  catch (e) { WS_STATE = "ctor_fail"; report("ws_fail", String(e)); setTimeout(connect, 10000); return; }
  WS = ws;
  WS_STATE = "connecting";
  ws.on("open", async () => {
    WS_STATE = "open";
    report("open");
    try {
      const tok = await getToken();
      ws.send(JSON.stringify({ op: 2, d: { token: "QQBot " + APPID + ":" + SECRET, intents: 1025, shard: [0, 1] } }));
      report("identified");
    } catch (e) { report("id_fail", String(e)); }
  });
  ws.on("message", (raw) => {
    let m; try { m = JSON.parse(raw.toString()); } catch { return; }
    if (m.op === 10) {
      HB = m.d.heartbeat_interval;
      if (HB_TIMER) clearInterval(HB_TIMER);
      HB_TIMER = setInterval(() => {
        if (ws.readyState === 1) { ws.send(JSON.stringify({ op: 1, d: SEQ })); HB_COUNT++; }
      }, HB);
      report("hello", HB);
    } else if (m.op === 0) {
      SEQ = m.s; handle(m);
    } else if (m.op === 11) { /* ack */ }
    else if (m.op === 9) {
      report("rejected", JSON.stringify(m.d).slice(0, 80));
    } else {
      report("op" + m.op, JSON.stringify(m).slice(0, 100));
    }
  });
  ws.on("close", (code) => {
    WS_STATE = "closed";
    report("close", String(code));
    if (HB_TIMER) clearInterval(HB_TIMER);
    setTimeout(connect, 5000);
  });
  ws.on("error", (e) => { WS_STATE = "error"; report("ws_err", String(e.message)); });
}

const http = require('http');
http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("qqbot alive " + WS_STATE);
}).listen(process.env.PORT || 10000);

report("start", "node " + process.version);
connect();
setInterval(() => getToken(true).catch(() => {}), 2 * 3600 * 1000);
setInterval(() => report("tick", "ws=" + WS_STATE + " hb=" + HB_COUNT + " seq=" + SEQ), 45000);
