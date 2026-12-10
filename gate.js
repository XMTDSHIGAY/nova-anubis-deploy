// 服务器侧 PoW 验证门 (Anubis 等效, 无外部依赖)
// 流程: client -> 本门(:PORT) -> [无 token: 甩验证页 | 有 token: 校验后代理到 nginx:80]
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 8080;
const BACKEND = '127.0.0.1';
const BACKEND_PORT = 80;
const DIFFICULTY = parseInt(process.env.DIFFICULTY || '18', 10); // 前导 0 bit
const SECRET = process.env.SIGNING_KEY || 'nova-pow-secret-change-me';
const COOKIE = 'nova_pow';

// 按天轮换的 challenge (真人一天只需解一次)
const day = Math.floor(Date.now() / 86400000);
const CHALLENGE = `nova-pow-${day}`;

function sha256hex(s) {
  return crypto.createHash('sha256').update(s).digest('hex');
}
function leadingZeroBits(hex) {
  let bits = 0;
  for (let i = 0; i < hex.length; i++) {
    const v = parseInt(hex[i], 16);
    if (v === 0) { bits += 4; continue; }
    if (v < 2) bits += 3; else if (v < 4) bits += 2; else if (v < 8) bits += 1;
    break;
  }
  return bits;
}
// 校验 nonce 是否满足难度
function validNonce(nonce) {
  try {
    return leadingZeroBits(sha256hex(CHALLENGE + ':' + nonce)) >= DIFFICULTY;
  } catch (e) { return false; }
}
// 签名的会话 cookie (验证通过后发, 后续请求免重算)
function sign() {
  const ts = Date.now();
  const mac = crypto.createHmac('sha256', SECRET).update('ok:' + day + ':' + ts).digest('hex');
  return ts + '.' + mac;
}
function verifySession(v) {
  if (!v || typeof v !== 'string') return false;
  const [ts, mac] = v.split('.');
  if (!ts || !mac) return false;
  if (Date.now() - Number(ts) > 7 * 86400000) return false; // 7 天过期
  const expect = crypto.createHmac('sha256', SECRET).update('ok:' + day + ':' + ts).digest('hex');
  return crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expect));
}

function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(c => {
    const i = c.indexOf('=');
    if (i > -1) out[c.slice(0, i).trim()] = c.slice(i + 1).trim();
  });
  return out;
}

// 代理到 nginx 后端
function proxy(req, res) {
  const opts = {
    hostname: BACKEND, port: BACKEND_PORT, path: req.url, method: req.method,
    headers: { ...req.headers, host: BACKEND + ':' + BACKEND_PORT },
  };
  const up = http.request(opts, (r) => {
    res.writeHead(r.statusCode, r.headers);
    r.pipe(res);
  });
  up.on('error', () => { res.writeHead(502); res.end('backend error'); });
  req.pipe(up);
}

// 验证页 (客户端算 PoW, 通过后设 cookie 并刷新)
const CHALLENGE_PAGE = `<!doctype html><html lang="zh"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>正在验证您的访问…</title>
<style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0b0912;color:#e7e5ef;font-family:ui-sans-serif,system-ui,-apple-system,"PingFang SC",sans-serif;text-align:center;padding:24px}
.box{max-width:480px}
h1{font-size:22px;margin:0 0 10px}
.sub{font-size:14px;color:#a78bfa;margin-bottom:20px}
.bar{width:240px;height:6px;background:rgba(255,255,255,.1);border-radius:3px;overflow:hidden;margin:0 auto 12px}
.bar>div{height:100%;width:0;background:linear-gradient(90deg,#7c3aed,#a78bfa);transition:width .2s}
.stat{font-size:12px;color:#8b85a0}
.note{font-size:11px;color:#6b6580;margin-top:24px;line-height:1.6}
</style></head><body><div class="box">
<h1>正在验证您的访问…</h1>
<div class="sub">Verifying you are human</div>
<div class="bar"><div id="b"></div></div>
<div class="stat" id="s">计算中…</div>
<div class="note">此验证用于阻止自动化爬取与 AI 滥用。<br>本站内容受版权法保护，禁止爬取与 AI 训练。</div>
</div>
<script>
const C=${JSON.stringify(CHALLENGE)}, D=${DIFFICULTY};
async function sha(s){const b=new TextEncoder().encode(s);const h=await crypto.subtle.digest('SHA-256',b);return [...new Uint8Array(h)].map(x=>x.toString(16).padStart(2,'0')).join('')}
function lz(h){let b=0;for(const ch of h){const v=parseInt(ch,16);if(v===0){b+=4;continue}if(v<2)b+=3;else if(v<4)b+=2;else if(v<8)b+=1;break}return b}
(async()=>{
 let n=0;
 while(true){
   const h=await sha(C+':'+n);
   if(lz(h)>=D){
     document.cookie='${COOKIE}='+n+';path=/;max-age=604800;SameSite=Lax';
     location.reload();return;
   }
   n++;
   if(n%2000===0){document.getElementById('b').style.width=Math.min(95,(n/60000)*100)+'%';document.getElementById('s').textContent='已计算 '+(n/1000).toFixed(0)+'k 次…';await new Promise(r=>setTimeout(r,0))}
 }
})();
</script></body></html>`;

const server = http.createServer((req, res) => {
  const cookies = parseCookies(req);
  // 1) 已有有效会话 → 放行到 nginx
  if (verifySession(cookies[COOKIE + '_ok'])) return proxy(req, res);
  // 2) 提交了 PoW nonce → 校验
  if (cookies[COOKIE] !== undefined) {
    if (validNonce(cookies[COOKIE])) {
      const sess = sign();
      res.setHeader('Set-Cookie', `${COOKIE}_ok=${sess};path=/;max-age=604800;SameSite=Lax`);
      return proxy(req, res);
    }
  }
  // 3) 无有效凭证 → 甩验证页 (curl/AI 只能拿到这个, 拿不到真实内容)
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(CHALLENGE_PAGE);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[pow-gate] listening :${PORT} -> nginx :${BACKEND_PORT} (difficulty ${DIFFICULTY})`);
});
