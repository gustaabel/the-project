import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

interface CacheEntry<T> {
  expires: number;
  value: T;
}

const cache = new Map<string, CacheEntry<unknown>>();

function getCached<T>(key: string): T | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expires) {
    cache.delete(key);
    return null;
  }
  return hit.value as T;
}

function setCached<T>(key: string, value: T, ttlMs: number): T {
  cache.set(key, { expires: Date.now() + ttlMs, value });
  return value;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

// --- SSRF Validation Utilities ---
function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some(n => Number.isNaN(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 192 && b === 0) return true;
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function isPrivateIp(rawIp: string): boolean {
  const ip = rawIp.toLowerCase().trim();
  const v4Mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (v4Mapped) return isPrivateIpv4(v4Mapped[1]);
  if (net.isIPv4(ip)) return isPrivateIpv4(ip);
  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // Unique local
    if (/^fe[89ab]/.test(ip)) return true; // Link-local fe80::/10
    if (ip.startsWith('ff')) return true; // Multicast
    return false;
  }
  return true;
}

function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (!host) return true;
  if (host === 'localhost' || host === '0.0.0.0' || host === '::1') return true;
  if (host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return true;
  if (host === 'metadata.google.internal') return true;
  if (net.isIP(host)) return isPrivateIp(host);
  return false;
}

async function assertPublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS URLs are supported');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Credentials in URL are not allowed');
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new Error('Private or local addresses cannot be proxied');
  }
  const records = await dns.lookup(parsed.hostname, { all: true });
  if (!records || records.length === 0) {
    throw new Error('Host could not be resolved');
  }
  for (const rec of records) {
    if (isPrivateIp(rec.address)) {
      throw new Error('Private or internal network target blocked');
    }
  }
  return parsed;
}

// --- In-Memory Cookie Jar for Proxied Sessions ---
const cookieJar = new Map<string, Map<string, string>>();

function getCookieDomain(hostname: string): string {
  const parts = hostname.toLowerCase().split('.');
  if (parts.length >= 2) {
    return parts.slice(-2).join('.');
  }
  return hostname.toLowerCase();
}

function getCookiesForUrl(targetUrl: string): string {
  try {
    const u = new URL(targetUrl);
    const domain = getCookieDomain(u.hostname);
    const domainJar = cookieJar.get(domain);
    if (!domainJar || domainJar.size === 0) return '';
    return Array.from(domainJar.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  } catch {
    return '';
  }
}

function storeCookiesFromHeaders(targetUrl: string, headers: Headers): void {
  try {
    const u = new URL(targetUrl);
    const domain = getCookieDomain(u.hostname);
    let domainJar = cookieJar.get(domain);
    if (!domainJar) {
      domainJar = new Map<string, string>();
      cookieJar.set(domain, domainJar);
    }

    const setCookies: string[] = typeof (headers as unknown as { getSetCookie?: () => string[] }).getSetCookie === 'function'
      ? (headers as unknown as { getSetCookie: () => string[] }).getSetCookie()
      : (headers.get('set-cookie') ? [headers.get('set-cookie')!] : []);

    for (const raw of setCookies) {
      const first = raw.split(';')[0].trim();
      const eqIdx = first.indexOf('=');
      if (eqIdx > 0) {
        const name = first.slice(0, eqIdx).trim();
        const value = first.slice(eqIdx + 1).trim();
        if (name) domainJar.set(name, value);
      }
    }
  } catch {
    // Ignore cookie parsing issues
  }
}

interface SafeFetchOptions {
  method?: string;
  body?: Buffer;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

async function safeFetchWithRedirects(rawUrl: string, options: SafeFetchOptions = {}) {
  let currentUrl = (await assertPublicUrl(rawUrl)).toString();
  const method = (options.method || 'GET').toUpperCase();
  const timeoutMs = options.timeoutMs ?? 12000;

  for (let hop = 0; hop < 6; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const outgoingHeaders: Record<string, string> = {
      'User-Agent': BROWSER_UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      ...(options.headers || {}),
    };

    const jarCookies = getCookiesForUrl(currentUrl);
    if (jarCookies) {
      outgoingHeaders['cookie'] = outgoingHeaders['cookie']
        ? `${outgoingHeaders['cookie']}; ${jarCookies}`
        : jarCookies;
    }

    try {
      const u = new URL(currentUrl);
      if (!outgoingHeaders['Referer']) outgoingHeaders['Referer'] = `${u.origin}/`;
      if (!outgoingHeaders['Origin']) outgoingHeaders['Origin'] = u.origin;
    } catch {}

    const reqInit: RequestInit = {
      method: hop === 0 ? method : 'GET',
      headers: outgoingHeaders,
      redirect: 'manual',
      signal: controller.signal,
    };

    if (hop === 0 && options.body && options.body.length > 0 && ['POST', 'PUT', 'PATCH'].includes(method)) {
      reqInit.body = new Uint8Array(options.body);
    }

    try {
      const upstream = await fetch(currentUrl, reqInit);
      storeCookiesFromHeaders(currentUrl, upstream.headers);

      if (upstream.status >= 300 && upstream.status < 400) {
        const loc = upstream.headers.get('location');
        if (!loc) return { upstream, finalUrl: currentUrl };
        const nextUrl = new URL(loc, currentUrl).toString();
        currentUrl = (await assertPublicUrl(nextUrl)).toString();
        continue;
      }
      return { upstream, finalUrl: currentUrl };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error('Too many redirects');
}

function escapeHtmlAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// --- Search Helpers ---
function cleanSearchUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    u.searchParams.delete('msockid');
    return u.toString();
  } catch {
    return rawUrl;
  }
}

function decodeBingTargetUrl(rawHref: string): string {
  const clean = decodeHtmlEntities(rawHref);
  try {
    const u = new URL(clean);
    if (u.hostname.endsWith('bing.com') && u.pathname.startsWith('/ck/')) {
      const encoded = u.searchParams.get('u');
      if (encoded && encoded.startsWith('a1')) {
        const decoded = Buffer.from(encoded.slice(2), 'base64url').toString('utf8');
        if (/^https?:\/\//i.test(decoded)) return cleanSearchUrl(decoded);
      }
    }
  } catch {
    // Fallback below
  }
  return cleanSearchUrl(clean);
}

interface SearchResultItem {
  title: string;
  url: string;
  displayUrl: string;
  snippet: string;
}

async function runBraveApiSearch(query: string, apiKey: string): Promise<SearchResultItem[]> {
  const endpoint = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=12`;
  const res = await fetch(endpoint, {
    headers: {
      Accept: 'application/json',
      'X-Subscription-Token': apiKey,
    },
  });
  if (!res.ok) throw new Error(`Brave API HTTP ${res.status}`);
  const data = (await res.json()) as {
    web?: { results?: Array<{ title?: string; url?: string; description?: string }> };
  };
  return (data.web?.results || [])
    .filter(r => r.url && r.title)
    .map(r => {
      const url = r.url!;
      let displayUrl = url;
      try {
        const parsed = new URL(url);
        displayUrl = `${parsed.hostname}${parsed.pathname === '/' ? '' : parsed.pathname}`;
      } catch {
        // Keep full URL
      }
      return {
        title: stripTags(r.title || ''),
        url,
        displayUrl,
        snippet: stripTags(r.description || ''),
      };
    });
}

async function runFallbackWebSearch(query: string): Promise<SearchResultItem[]> {
  const results: SearchResultItem[] = [];
  const seen = new Set<string>();

  try {
    const res = await fetch(`https://www.bing.com/search?q=${encodeURIComponent(query)}&setlang=en`, {
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (res.ok) {
      const html = await res.text();
      const blocks = html.matchAll(/<li class="b_algo"[^>]*>([\s\S]*?)<\/li>/g);
      for (const match of blocks) {
        const block = match[1];
        const linkMatch = block.match(/<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
        if (!linkMatch) continue;
        const targetUrl = decodeBingTargetUrl(linkMatch[1]);
        if (!/^https?:\/\//i.test(targetUrl) || seen.has(targetUrl)) continue;
        seen.add(targetUrl);
        const snipMatch = block.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
        let displayUrl = targetUrl;
        try {
          const parsed = new URL(targetUrl);
          displayUrl = `${parsed.hostname}${parsed.pathname === '/' ? '' : parsed.pathname}`;
        } catch {
          // ignore
        }
        results.push({
          title: stripTags(linkMatch[2]),
          url: targetUrl,
          displayUrl,
          snippet: snipMatch ? stripTags(snipMatch[1]) : '',
        });
        if (results.length >= 10) break;
      }
    }
  } catch {
    // Fall through to Wikipedia
  }

  if (results.length < 4) {
    try {
      const wikiRes = await fetch(
        `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(query)}&limit=6&format=json`,
        { headers: { 'User-Agent': BROWSER_UA } },
      );
      if (wikiRes.ok) {
        const wiki = (await wikiRes.json()) as [string, string[], string[], string[]];
        const titles = wiki[1] || [];
        const descs = wiki[2] || [];
        const urls = wiki[3] || [];
        for (let i = 0; i < titles.length; i++) {
          const u = urls[i];
          if (!u || seen.has(u)) continue;
          seen.add(u);
          results.push({
            title: titles[i],
            url: u,
            displayUrl: 'en.wikipedia.org',
            snippet: descs[i] || `Wikipedia article for ${titles[i]}.`,
          });
        }
      }
    } catch {
      // Ignore
    }
  }

  return results;
}

// --- Proxy HTML & CSS Rewriting ---
function resolveProxyUrl(raw: string, baseUrl: string): string | null {
  const val = decodeHtmlEntities(raw).trim();
  if (!val || /^(data:|blob:|javascript:|mailto:|tel:|about:|#)/i.test(val)) return null;
  try {
    const resolved = new URL(val, baseUrl).toString();
    return /^https?:\/\//i.test(resolved) ? resolved : null;
  } catch {
    return null;
  }
}

function rewriteCssUrls(css: string, baseUrl: string): string {
  return css
    .replace(/url\(\s*(['"]?)([^)'"\s]+)\1\s*\)/gi, (full, quote, rawUrl) => {
      const abs = resolveProxyUrl(rawUrl, baseUrl);
      if (!abs) return full;
      return `url(${quote}/api/proxy?url=${encodeURIComponent(abs)}${quote})`;
    })
    .replace(/@import\s+(['"])([^'"]+)\1/gi, (full, quote, rawUrl) => {
      const abs = resolveProxyUrl(rawUrl, baseUrl);
      if (!abs) return full;
      return `@import ${quote}/api/proxy?url=${encodeURIComponent(abs)}${quote}`;
    });
}

function rewriteSrcset(value: string, baseUrl: string): string {
  return value
    .split(',')
    .map(part => {
      const trimmed = part.trim();
      if (!trimmed) return '';
      const spaceIdx = trimmed.search(/\s/);
      const rawUrl = spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx);
      const descriptor = spaceIdx === -1 ? '' : trimmed.slice(spaceIdx);
      const abs = resolveProxyUrl(rawUrl, baseUrl);
      return abs ? `/api/proxy?url=${encodeURIComponent(abs)}${descriptor}` : trimmed;
    })
    .filter(Boolean)
    .join(', ');
}

function isBotChallengePage(status: number, html: string): boolean {
  if (status !== 403 && status !== 503 && status !== 429) return false;
  return /cf-browser-verification|challenge-platform|__cf_chl_|Just a moment\.\.\.|Attention Required!\s*\|\s*Cloudflare/i.test(html);
}

function rewriteProxiedHtml(rawHtml: string, finalUrl: string): string {
  let html = rawHtml;
  // Strip meta CSP, base tags, and SRI integrity/crossorigin attributes that break proxied subresources
  html = html.replace(/<meta[^>]+http-equiv=["']?Content-Security-Policy["']?[^>]*>/gi, '');
  html = html.replace(/<base\b[^>]*>/gi, '');
  html = html.replace(/\s+(?:integrity|crossorigin)=("[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // Rewrite asset attributes (script src, img src/data-src, video/source/iframe src, link stylesheets/icons)
  html = html.replace(
    /<(img|script|iframe|source|video|audio|embed|track|input)\b([^>]*?)\s(src|poster|data-src)=("([^"]*)"|'([^']*)')/gi,
    (full, tag, before, attr, _quoted, dq, sq) => {
      const val = dq !== undefined ? dq : sq;
      const abs = resolveProxyUrl(val, finalUrl);
      if (!abs) return full;
      return `<${tag}${before} ${attr}="/api/proxy?url=${encodeURIComponent(abs)}"`;
    },
  );

  // Rewrite <link ... href="..."> (stylesheets, icons, preloads; skip canonical/alternate)
  html = html.replace(
    /<link\b([^>]*?)\shref=("([^"]*)"|'([^']*)')([^>]*)>/gi,
    (full, before, _quoted, dq, sq, after) => {
      const attrs = `${before} ${after}`;
      if (/rel=["']?(?:canonical|alternate)\b/i.test(attrs)) return full;
      const val = dq !== undefined ? dq : sq;
      const abs = resolveProxyUrl(val, finalUrl);
      if (!abs) return full;
      return `<link${before} href="/api/proxy?url=${encodeURIComponent(abs)}"${after}>`;
    },
  );

  // Rewrite srcset attributes
  html = html.replace(/\ssrcset=("([^"]*)"|'([^']*)')/gi, (_full, _q, dq, sq) => {
    const val = dq !== undefined ? dq : sq;
    return ` srcset="${escapeHtmlAttr(rewriteSrcset(val, finalUrl))}"`;
  });

  // Rewrite inline <style> blocks
  html = html.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_m, open, css, close) => {
    return `${open}${rewriteCssUrls(css, finalUrl)}${close}`;
  });

  // Safe JSON serialization of finalUrl for inline runtime script
  const safeJsonUrl = JSON.stringify(finalUrl).replace(/</g, '\\u003c');
  const runtimeShim = `<script>(function(){
var REAL_URL=${safeJsonUrl};
window.__ZG_REAL_URL__=REAL_URL;

/* Anti-frame & anti-sandbox deception for Roblox / perimeter defenses */
try {
  Object.defineProperty(window, 'top', { get: function() { return window; }, configurable: false });
} catch(e) {}
try {
  Object.defineProperty(window, 'parent', { get: function() { return window; }, configurable: false });
} catch(e) {}
try {
  Object.defineProperty(window, 'frameElement', { get: function() { return null; }, configurable: false });
} catch(e) {}

/* Spoof document.domain to match target host */
try {
  var realHost = new URL(REAL_URL).hostname;
  Object.defineProperty(document, 'domain', { get: function() { return realHost; }, set: function() {}, configurable: true });
} catch(e) {}

/* Seamless document.cookie fallback in sandboxed iframe */
(function(){
  var memCookies = Object.create(null);
  var nativeWorks = false;
  try {
    var c = document.cookie;
    nativeWorks = true;
  } catch(e){}
  if (!nativeWorks) {
    try {
      Object.defineProperty(document, 'cookie', {
        get: function() {
          return Object.keys(memCookies).map(function(k){ return k + '=' + memCookies[k]; }).join('; ');
        },
        set: function(val) {
          if (!val || typeof val !== 'string') return;
          var pair = val.split(';')[0].split('=');
          var name = (pair[0] || '').trim();
          var value = (pair.slice(1).join('=') || '').trim();
          if (name) memCookies[name] = value;
        },
        configurable: true
      });
    } catch(e2){}
  }
})();

function toRealUrl(u){
  if(!u||typeof u!=='string')return u;
  var t=u.trim();
  if(!t||/^(data:|blob:|javascript:|mailto:|tel:|#)/i.test(t))return t;
  try{
    var p=new URL(t,window.location.href);
    if(p.pathname==='/api/proxy'&&p.searchParams.get('url'))return p.searchParams.get('url');
  }catch(e){}
  try{return new URL(t,REAL_URL).href;}catch(e){return t;}
}
function toProxyUrl(u){
  if(!u||typeof u!=='string')return u;
  var t=u.trim();
  if(!t||/^(data:|blob:|javascript:|mailto:|tel:|#)/i.test(t))return t;
  if(t.indexOf('/api/proxy?url=')===0||t.indexOf(window.location.origin+'/api/proxy?url=')===0)return t;
  var abs=toRealUrl(t);
  if(/^https?:\\/\\//i.test(abs))return '/api/proxy?url='+encodeURIComponent(abs);
  return t;
}
function makeMemoryStorage(){
  var map=Object.create(null);
  return {
    get length(){return Object.keys(map).length;},
    key:function(i){return Object.keys(map)[i]||null;},
    getItem:function(k){k=String(k);return Object.prototype.hasOwnProperty.call(map,k)?map[k]:null;},
    setItem:function(k,v){map[String(k)]=String(v);},
    removeItem:function(k){delete map[String(k)];},
    clear:function(){map=Object.create(null);}
  };
}
try{var x=window.localStorage;x.getItem('__zg_t');}catch(e){
  try{Object.defineProperty(window,'localStorage',{value:makeMemoryStorage(),configurable:true});}catch(e2){}
}
try{var y=window.sessionStorage;y.getItem('__zg_t');}catch(e){
  try{Object.defineProperty(window,'sessionStorage',{value:makeMemoryStorage(),configurable:true});}catch(e2){}
}
if(window.fetch){
  var origFetch=window.fetch.bind(window);
  window.fetch=function(input,init){
    if(typeof input==='string'){return origFetch(toProxyUrl(input),init);}
    if(input&&typeof Request!=='undefined'&&input instanceof Request){
      var nextUrl=toProxyUrl(input.url);
      if(nextUrl!==input.url){return origFetch(new Request(nextUrl,input),init);}
    }
    return origFetch(input,init);
  };
}
if(window.XMLHttpRequest){
  var origOpen=XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open=function(method,url){
    var args=Array.prototype.slice.call(arguments);
    if(typeof url==='string')args[1]=toProxyUrl(url);
    return origOpen.apply(this,args);
  };
}
['pushState','replaceState'].forEach(function(fn){
  var orig=history[fn];
  history[fn]=function(state,title,url){
    if(url){
      var next=toRealUrl(String(url));
      if(/^https?:\\/\\//i.test(next)){
        REAL_URL=next;
        window.__ZG_REAL_URL__=next;
        try{window.parent.postMessage({type:'zg-proxy-url-sync',url:next},'*');}catch(e){}
      }
    }
    try{return orig.call(history,state,title,'/api/proxy?url='+encodeURIComponent(REAL_URL));}catch(e){}
  };
});
window.open=function(u){
  if(u){
    var next=toRealUrl(String(u));
    if(/^https?:\\/\\//i.test(next)){window.parent.postMessage({type:'zg-proxy-navigate',url:next},'*');}
  }
  return null;
};
document.addEventListener('click',function(e){
  var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;
  if(!a)return;
  var h=a.getAttribute('href');
  if(!h||h.charAt(0)==='#'||/^javascript:/i.test(h))return;
  var next=toRealUrl(h);
  if(/^https?:\\/\\//i.test(next)){
    e.preventDefault();
    window.parent.postMessage({type:'zg-proxy-navigate',url:next},'*');
  }
},true);
document.addEventListener('submit',function(e){
  var form=e.target;
  if(!form||form.tagName!=='FORM')return;
  var method=(form.getAttribute('method')||'GET').toUpperCase();
  var action=form.getAttribute('action')||REAL_URL;
  var target=toRealUrl(action);
  if(!/^https?:\\/\\//i.test(target))return;
  if(method==='GET'){
    e.preventDefault();
    var u=new URL(target);
    var fd=new FormData(form);
    fd.forEach(function(val,key){if(typeof val==='string')u.searchParams.append(key,val);});
    window.parent.postMessage({type:'zg-proxy-navigate',url:u.toString()},'*');
  } else {
    form.action='/api/proxy?url='+encodeURIComponent(target);
  }
},true);
try{window.parent.postMessage({type:'zg-proxy-url-sync',url:REAL_URL},'*');}catch(e){}
})();</script>`;

  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, match => `${match}${runtimeShim}`);
  }
  return `${runtimeShim}${html}`;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // Search Engine API (Brave API if key configured, otherwise real live web search)
  app.get('/api/search', async (req: Request, res: Response) => {
    const q = String(req.query.q || '').trim().slice(0, 240);
    if (!q) {
      res.status(400).json({ error: 'Query parameter q is required' });
      return;
    }
    const cacheKey = `search:${q.toLowerCase()}`;
    const cached = getCached<unknown>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const braveKey = (process.env.BRAVE_SEARCH_API_KEY || '').trim();
    const braveUrl = `https://search.brave.com/search?q=${encodeURIComponent(q)}`;
    try {
      let results: SearchResultItem[] = [];
      let source = 'Brave Proxy Index';
      if (braveKey) {
        try {
          results = await runBraveApiSearch(q, braveKey);
          source = 'Brave Search API';
        } catch {
          results = await runFallbackWebSearch(q);
        }
      } else {
        results = await runFallbackWebSearch(q);
      }
      const payload = setCached(cacheKey, { query: q, source, braveUrl, results }, 5 * 60 * 1000);
      res.json(payload);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Search failed',
        braveUrl,
        results: [],
      });
    }
  });

  // Raw body parser for proxy requests (POST/PUT/PATCH to target APIs like Roblox)
  app.use('/api/proxy', express.raw({ type: '*/*', limit: '10mb' }));

  // CORS Preflight for proxied browser requests
  app.options('/api/proxy', (req: Request, res: Response) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    } else {
      res.setHeader('Access-Control-Allow-Origin', '*');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, DELETE, PATCH, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Accept, Origin, Cookie');
    res.setHeader('Access-Control-Max-Age', '86400');
    res.status(204).end();
  });

  // SSRF-hardened Web Proxy for built-in browser iframe (supporting GET, POST, PUT, etc.)
  app.all('/api/proxy', async (req: Request, res: Response) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    } else {
      res.setHeader('Access-Control-Allow-Origin', '*');
    }
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Accept, Origin, Cookie');

    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl) {
      res.status(400).send('Missing url parameter');
      return;
    }

    try {
      const forwardHeaders: Record<string, string> = {};
      if (req.headers['content-type']) {
        forwardHeaders['content-type'] = String(req.headers['content-type']);
      }
      if (req.headers['authorization']) {
        forwardHeaders['authorization'] = String(req.headers['authorization']);
      }

      const bodyBuffer = Buffer.isBuffer(req.body)
        ? req.body
        : typeof req.body === 'string'
        ? Buffer.from(req.body)
        : undefined;

      const { upstream, finalUrl } = await safeFetchWithRedirects(rawUrl, {
        method: req.method,
        body: bodyBuffer,
        headers: forwardHeaders,
      });

      const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
      const buffer = Buffer.from(await upstream.arrayBuffer());
      if (buffer.byteLength > 10 * 1024 * 1024) {
        res.status(413).send('Proxied response exceeds 10 MB limit');
        return;
      }

      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      if (/text\/html|application\/xhtml\+xml/i.test(contentType)) {
        const rawHtml = buffer.toString('utf8');
        if (isBotChallengePage(upstream.status, rawHtml)) {
          res.status(upstream.status).setHeader('Content-Type', 'text/html; charset=utf-8').send(
            `<!doctype html><html><body style="margin:0;padding:36px;font-family:system-ui,sans-serif;background:#09090d;color:#f4f4f6;">
              <h2 style="margin:0 0 10px;">Bot protection blocked proxy access</h2>
              <p style="color:#a4a4b2;max-width:520px;line-height:1.55;"><strong>${escapeHtmlAttr(new URL(finalUrl).hostname)}</strong> uses Cloudflare browser verification that rejects server-side proxy requests. Click <strong>New Tab</strong> or toggle <strong>Proxy: Off</strong> in the toolbar above.</p>
            </body></html>`,
          );
          return;
        }
        const rewritten = rewriteProxiedHtml(rawHtml, finalUrl);
        res.status(upstream.status);
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.send(rewritten);
        return;
      }

      if (/text\/css/i.test(contentType)) {
        const rewrittenCss = rewriteCssUrls(buffer.toString('utf8'), finalUrl);
        res.status(upstream.status);
        res.setHeader('Content-Type', 'text/css; charset=utf-8');
        res.send(rewrittenCss);
        return;
      }

      res.status(upstream.status);
      res.setHeader('Content-Type', contentType);
      res.send(buffer);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to proxy target URL';
      res.status(502).setHeader('Content-Type', 'text/html; charset=utf-8').send(
        `<!doctype html><html><body style="margin:0;padding:32px;font-family:sans-serif;background:#09090d;color:#f4f4f6;"><h2>Proxy could not load this page</h2><p style="color:#a4a4b2;">${escapeHtmlAttr(msg)}</p></body></html>`,
      );
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Zawad Games server listening on http://localhost:${PORT}`);
  });
}

startServer().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
