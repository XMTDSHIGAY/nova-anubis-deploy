// QQ Bot 网关客户端（Node，跑在 Render nova 服务）
const WebSocket = require('ws');

const APPID = "1906734963";
const SECRET = "ZsCXsEaxLj8XxNoGiBe8d8eAhJvYBpU9";
const WORKER_CMD = "https://nova.lovess.eu.cc/qq/cmd";
const API_KEY = "83084db6db5b150292db73f0b8ffdca4e59b14dfd7db0e9f";

let ACCESS_TOKEN = "", TOKEN_EXP = 0;
let SEQ = null, SESSION_ID = "";
let WS = null, HB = 41250, HB_TIMER = null;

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
  console.log("[token] refreshed, len", ACCESS_TOKEN.length);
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
    if (!r.ok) console.log("[reply] HTTP", r.status, (await r.text()).slice(0, 200));
  } catch (e) {
    console.log("[reply] ERR", String(e));
  }
}

function handle(ev) {
  const t = ev.t;
  if (t === "READY") {
    SESSION_ID = ev.d.session_id;
    console.log("[READY]", ev.d.user.username, "session", SESSION_ID);
    return;
  }
  if (t === "C2C_MESSAGE_CREATE") {
    const d = ev.d, author = d.author?.id || "", text = (d.content || "").trim();
    console.log("[C2C]", author, text);
    if (text.startsWith("/")) {
      runCmd(text, author).then(res => reply("c2c", author, d.id, res));
    }
    return;
  }
  if (t === "GROUP_AT_MESSAGE_CREATE") {
    const d = ev.d, author = d.author?.id || "";
    const text = (d.content || "").replace(/<@!?\d+>/g, "").trim();
    console.log("[GROUP]", author, text);
    if (text.startsWith("/")) {
      runCmd(text, author).then(res => reply("group", d.group_openid, d.id, res));
    }
  }
}

function connect() {
  const ws = new WebSocket("wss://api.sgroup.qq.com/websocket");
  WS = ws;
  ws.on("open", async () => {
    console.log("[open] connected");
    try {
      const tok = await getToken();
      ws.send(JSON.stringify({ op: 2, d: { token: "QQBot " + tok, intents: 1025, shard: [0, 1] } }));
      console.log("[identify] sent");
    } catch (e) { console.log("[identify] ERR", String(e)); }
  });
  ws.on("message", (raw) => {
    let m; try { m = JSON.parse(raw.toString()); } catch { return; }
    if (m.op === 10) {
      HB = m.d.heartbeat_interval;
      console.log("[hello] hb", HB);
      if (HB_TIMER) clearInterval(HB_TIMER);
      HB_TIMER = setInterval(() => {
        if (ws.readyState === 1) ws.send(JSON.stringify({ op: 1, d: SEQ }));
      }, HB);
    } else if (m.op === 0) {
      SEQ = m.s; handle(m);
    } else if (m.op === 11) { /* hb ack */ }
    else { console.log("[op" + m.op + "]", JSON.stringify(m).slice(0, 120)); }
  });
  ws.on("close", (code) => {
    console.log("[close]", code, "reconnect in 5s");
    if (HB_TIMER) clearInterval(HB_TIMER);
    setTimeout(connect, 5000);
  });
  ws.on("error", (e) => console.log("[wserr]", e.message));
}

// 健康检查（Render 用）
const http = require('http');
http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("qqbot alive");
}).listen(process.env.PORT || 10000);

connect();
setInterval(() => getToken(true).catch(() => {}), 2 * 3600 * 1000);
console.log("QQBot started");
