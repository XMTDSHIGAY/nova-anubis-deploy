// QQ Bot 网关客户端（Node，Render nova 服务）+ 完整状态日志
const WebSocket = require('ws');
const APPID = "1906734963";
const SECRET = "ZsCXsEaxLj8XxNoGiBe8d8eAhJvYBpU9";
const WORKER_CMD = "https://nova.lovess.eu.cc/qq/cmd";
const API_KEY = "83084db6db5b150292db73f0b8ffdca4e59b14dfd7db0e9f";

const LOG = [];
function L(m) { LOG.push({ t: Date.now(), m: String(m).slice(0, 200) }); if (LOG.length > 30) LOG.shift(); }

let ACCESS_TOKEN = "", TOKEN_EXP = 0;
let SEQ = null, SESSION_ID = "", WS_STATE = "none", CLOSE_CODE = "";
let WS = null, HB = 41250, HB_TIMER = null, HB_COUNT = 0;

async function getToken(force) {
  if (!force && ACCESS_TOKEN && Date.now() < TOKEN_EXP - 120000) return ACCESS_TOKEN;
  const r = await fetch("https://bots.qq.com/app/getAppAccessToken", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ appId: APPID, clientSecret: SECRET }),
  });
  const j = await r.json();
  ACCESS_TOKEN = j.access_token; TOKEN_EXP = Date.now() + (j.expires_in || 7000) * 1000;
  L("token ok len=" + String(ACCESS_TOKEN || "").length);
  return ACCESS_TOKEN;
}

async function runCmd(cmd, openid) {
  const t0 = Date.now();
  try {
    const r = await fetch(WORKER_CMD, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Api-Key": API_KEY },
      body: JSON.stringify({ cmd, user_openid: openid }),
    });
    const j = await r.json().catch(() => ({ msg: "worker err " + r.status }));
    const s = String(j.msg || JSON.stringify(j));
    L("cmd [" + cmd + "] -> " + s.slice(0, 100) + " (" + (Date.now() - t0) + "ms)");
    return s.slice(0, 1800);
  } catch (e) { L("cmd fail " + e); return "命令服务异常: " + e; }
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
    const txt = await r.text().catch(() => "");
    L("reply " + (r.ok ? "OK" : "FAIL " + r.status) + " " + txt.slice(0, 80));
  } catch (e) { L("reply err " + e); }
}

function handle(ev) {
  const t = ev.t;
  L("evt " + t);
  if (t === "READY") { SESSION_ID = ev.d.session_id; L("READY session=" + SESSION_ID); return; }
  if (t === "C2C_MESSAGE_CREATE") {
    const d = ev.d, author = d.author?.id || "", text = (d.content || "").trim();
    L("C2C from " + author + " id=" + d.id + " text=" + text.slice(0, 60));
    if (text.startsWith("/")) runCmd(text, author).then(res => reply("c2c", author, d.id, res));
    return;
  }
  if (t === "GROUP_AT_MESSAGE_CREATE") {
    const d = ev.d, author = d.author?.id || "";
    const text = (d.content || "").replace(/<@!?\d+>/g, "").trim();
    L("GROUP from " + author + " text=" + text.slice(0, 60));
    if (text.startsWith("/")) runCmd(text, author).then(res => reply("group", d.group_openid, d.id, res));
  }
}

function connect() {
  L("connect start");
  let ws;
  try { ws = new WebSocket("wss://api.sgroup.qq.com/websocket"); }
  catch (e) { WS_STATE = "ctor_fail"; L("ctor fail " + e); setTimeout(connect, 10000); return; }
  WS = ws; WS_STATE = "connecting";
  ws.on("open", async () => {
    WS_STATE = "open"; L("ws open");
    try {
      const tok = await getToken();
      ws.send(JSON.stringify({ op: 2, d: { token: "QQBot " + tok, intents: 1025, shard: [0, 1] } }));
      L("identify sent");
    } catch (e) { L("id fail " + e); }
  });
  ws.on("message", (raw) => {
    let m; try { m = JSON.parse(raw.toString()); } catch { return; }
    if (m.op === 10) {
      HB = m.d.heartbeat_interval;
      if (HB_TIMER) clearInterval(HB_TIMER);
      HB_TIMER = setInterval(() => { if (ws.readyState === 1) { ws.send(JSON.stringify({ op: 1, d: SEQ })); HB_COUNT++; } }, HB);
      L("hello hb=" + HB);
    } else if (m.op === 0) { SEQ = m.s; handle(m); }
    else if (m.op === 11) { L("ack"); }
    else if (m.op === 9) { L("REJECTED " + JSON.stringify(m.d)); }
    else { L("op" + m.op + " " + JSON.stringify(m).slice(0, 100)); }
  });
  ws.on("close", (code, r) => { WS_STATE = "closed"; CLOSE_CODE = code + ":" + r; L("close " + code + " " + r); if (HB_TIMER) clearInterval(HB_TIMER); setTimeout(connect, 5000); });
  ws.on("error", (e) => { WS_STATE = "error"; L("ws err " + e.message); });
}

const http = require('http');
http.createServer((req, res) => {
  const body = JSON.stringify({
    ws: WS_STATE, close: CLOSE_CODE, seq: SEQ, hb: HB_COUNT, session: SESSION_ID ? "yes" : "no",
    wsReadyState: WS ? WS.readyState : -1, uptime: process.uptime(), log: LOG,
  });
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(body);
}).listen(process.env.PORT || 10000);

L("start node " + process.version);
getToken(true).then(() => connect()).catch(e => { L("tokfail " + e); connect(); });
setInterval(() => getToken(true).catch(() => {}), 2 * 3600 * 1000);
