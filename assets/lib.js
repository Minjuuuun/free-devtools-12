/* DevLib — 12종 도구 공용 순수 로직 (브라우저/Node 겸용, 외부 의존성 0) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DevLib = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const L = {};
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

  /* ---------- 1. CSV / JSON ---------- */
  L.parseCsv = function (text, delim) {
    delim = delim || ',';
    const rows = []; let row = [], f = '', q = false, i = 0, any = false;
    text = String(text).replace(/^﻿/, '');
    while (i < text.length) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { f += '"'; i += 2; continue; } q = false; i++; continue; }
        f += c; i++; continue;
      }
      if (c === '"' && f === '') { q = true; any = true; i++; continue; }
      if (c === delim) { row.push(f); f = ''; any = true; i++; continue; }
      if (c === '\r' || c === '\n') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(f); rows.push(row); row = []; f = ''; any = false; i++; continue;
      }
      f += c; i++; any = true;
    }
    if (q) throw new Error('따옴표가 닫히지 않았습니다 (unterminated quote)');
    if (f !== '' || row.length || any) { row.push(f); rows.push(row); }
    return rows;
  };
  L.csvEscape = function (v, delim) {
    delim = delim || ',';
    const s = v == null ? '' : String(v);
    return (s.includes(delim) || /["\r\n]/.test(s) || /^\s|\s$/.test(s)) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  L.stringifyCsv = function (rows, delim) {
    delim = delim || ',';
    return rows.map((r) => r.map((v) => L.csvEscape(v, delim)).join(delim)).join('\n');
  };
  L.flatten = function (v, prefix, out) {
    out = out || {}; prefix = prefix || '';
    if (Array.isArray(v)) {
      if (!v.length) out[prefix] = '[]';
      else v.forEach((x, i) => L.flatten(x, prefix ? prefix + '.' + i : String(i), out));
    } else if (isObj(v)) {
      const ks = Object.keys(v);
      if (!ks.length) out[prefix] = '{}';
      else ks.forEach((k) => L.flatten(v[k], prefix ? prefix + '.' + k : k, out));
    } else out[prefix] = v;
    return out;
  };
  L.unflatten = function (flat) {
    const res = {};
    for (const key of Object.keys(flat)) {
      const parts = key.split('.'); let cur = res;
      parts.forEach((p, idx) => {
        const last = idx === parts.length - 1;
        const nextIsIdx = !last && /^\d+$/.test(parts[idx + 1]);
        if (last) cur[p] = flat[key];
        else { if (cur[p] == null || typeof cur[p] !== 'object') cur[p] = nextIsIdx ? [] : {}; cur = cur[p]; }
      });
    }
    return res;
  };
  L.jsonToCsv = function (input, delim) {
    delim = delim || ',';
    let data = typeof input === 'string' ? JSON.parse(input) : input;
    if (!Array.isArray(data)) data = [data];
    const flats = data.map((d) => (isObj(d) || Array.isArray(d)) ? L.flatten(d) : { value: d });
    const cols = [];
    flats.forEach((f) => Object.keys(f).forEach((k) => { if (!cols.includes(k)) cols.push(k); }));
    const rows = [cols].concat(flats.map((f) => cols.map((c) => {
      const v = f[c]; return v === undefined || v === null ? '' : (typeof v === 'object' ? JSON.stringify(v) : v);
    })));
    return L.stringifyCsv(rows, delim);
  };
  L.inferValue = function (s) {
    if (s === '') return null;
    if (s === 'true') return true; if (s === 'false') return false; if (s === 'null') return null;
    if (s === '[]') return []; if (s === '{}') return {};
    if (/^-?(0|[1-9]\d*)(\.\d+)?([eE][-+]?\d+)?$/.test(s)) return Number(s);
    return s;
  };
  L.csvToJson = function (text, delim, opts) {
    opts = opts || {};
    const rows = L.parseCsv(text, delim || ',');
    if (!rows.length) return [];
    const head = rows[0];
    return rows.slice(1).filter((r) => !(r.length === 1 && r[0] === '')).map((r) => {
      const flat = {};
      head.forEach((h, i) => { const raw = r[i] === undefined ? '' : r[i]; flat[h] = opts.infer === false ? raw : L.inferValue(raw); });
      return opts.unflatten === false ? flat : L.unflatten(flat);
    });
  };

  /* ---------- 2. JSON Schema Draft-07 ---------- */
  const FMT = {
    'date-time': /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/,
    date: /^\d{4}-\d{2}-\d{2}$/,
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    uri: /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^\s]+$/,
    uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  };
  L.detectFormat = function (s) {
    for (const k of ['date-time', 'date', 'email', 'uri', 'uuid']) if (FMT[k].test(s)) return k;
    return null;
  };
  const deepEq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  L.mergeSchemas = function (list) {
    let acc = list[0];
    for (let i = 1; i < list.length; i++) acc = mergeTwo(acc, list[i]);
    return acc;
  };
  function mergeTwo(a, b) {
    if (deepEq(a, b)) return a;
    if (a.anyOf || b.anyOf) {
      const parts = [].concat(a.anyOf || [a], b.anyOf || [b]); const out = [];
      parts.forEach((p) => {
        const idx = out.findIndex((o) => o.type === p.type);
        if (idx >= 0) out[idx] = mergeTwo(out[idx], p); else out.push(p);
      });
      return out.length === 1 ? out[0] : { anyOf: out };
    }
    if (a.type === b.type) {
      if (a.type === 'object') {
        const props = {}; const ka = Object.keys(a.properties || {}), kb = Object.keys(b.properties || {});
        new Set(ka.concat(kb)).forEach((k) => {
          const pa = (a.properties || {})[k], pb = (b.properties || {})[k];
          props[k] = pa && pb ? mergeTwo(pa, pb) : (pa || pb);
        });
        const req = (a.required || []).filter((k) => (b.required || []).includes(k));
        const o = { type: 'object', properties: props };
        if (req.length) o.required = req;
        if (a.additionalProperties === false && b.additionalProperties === false) o.additionalProperties = false;
        return o;
      }
      if (a.type === 'array') {
        const o = { type: 'array' };
        if (a.items && b.items) o.items = mergeTwo(a.items, b.items); else if (a.items || b.items) o.items = a.items || b.items;
        return o;
      }
      if (a.type === 'string') { const o = { type: 'string' }; if (a.format && a.format === b.format) o.format = a.format; return o; }
      return { type: a.type };
    }
    if ((a.type === 'integer' && b.type === 'number') || (a.type === 'number' && b.type === 'integer')) return { type: 'number' };
    return { anyOf: [a, b] };
  }
  L.inferSchema = function (v, opts) {
    opts = opts || {};
    if (v === null) return { type: 'null' };
    if (typeof v === 'boolean') return { type: 'boolean' };
    if (typeof v === 'number') return { type: Number.isInteger(v) ? 'integer' : 'number' };
    if (typeof v === 'string') { const f = opts.formats === false ? null : L.detectFormat(v); return f ? { type: 'string', format: f } : { type: 'string' }; }
    if (Array.isArray(v)) {
      const o = { type: 'array' };
      if (v.length) o.items = L.mergeSchemas(v.map((x) => L.inferSchema(x, opts)));
      return o;
    }
    const props = {}; Object.keys(v).forEach((k) => { props[k] = L.inferSchema(v[k], opts); });
    const o = { type: 'object', properties: props };
    const keys = Object.keys(v);
    if (opts.required !== false && keys.length) o.required = keys;
    if (opts.additionalProperties === false) o.additionalProperties = false;
    return o;
  };
  L.generateSchema = function (sample, opts) {
    const s = L.inferSchema(typeof sample === 'string' ? JSON.parse(sample) : sample, opts);
    return Object.assign({ $schema: 'http://json-schema.org/draft-07/schema#' }, s);
  };
  const typeOf = (v) => v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v === 'number' ? (Number.isInteger(v) ? 'integer' : 'number') : typeof v;
  L.validate = function (schema, data, path) {
    path = path || '$'; const errs = [];
    const err = (m) => errs.push(path + ': ' + m);
    if (schema === true || schema == null) return errs;
    if (schema === false) { err('스키마가 false 입니다'); return errs; }
    const t = typeOf(data);
    if (schema.anyOf) { if (!schema.anyOf.some((s) => L.validate(s, data, path).length === 0)) err('anyOf 중 어느 것도 일치하지 않음'); }
    if (schema.oneOf) { const n = schema.oneOf.filter((s) => L.validate(s, data, path).length === 0).length; if (n !== 1) err('oneOf 일치 개수 ' + n + ' (정확히 1이어야 함)'); }
    if (schema.allOf) schema.allOf.forEach((s) => errs.push(...L.validate(s, data, path)));
    if (schema.type) {
      const types = [].concat(schema.type);
      if (!types.some((x) => x === t || (x === 'number' && t === 'integer'))) { err('타입 ' + types.join('|') + ' 이어야 하는데 ' + t); return errs; }
    }
    if (schema.enum && !schema.enum.some((e) => deepEq(e, data))) err('enum 값이 아님');
    if ('const' in schema && !deepEq(schema.const, data)) err('const 와 다름');
    if (t === 'string') {
      if (schema.minLength != null && [...data].length < schema.minLength) err('minLength ' + schema.minLength + ' 미만');
      if (schema.maxLength != null && [...data].length > schema.maxLength) err('maxLength ' + schema.maxLength + ' 초과');
      if (schema.pattern && !new RegExp(schema.pattern).test(data)) err('pattern 불일치');
      if (schema.format && FMT[schema.format] && !FMT[schema.format].test(data)) err('format ' + schema.format + ' 불일치');
    }
    if (t === 'number' || t === 'integer') {
      if (schema.minimum != null && data < schema.minimum) err('minimum ' + schema.minimum + ' 미만');
      if (schema.maximum != null && data > schema.maximum) err('maximum ' + schema.maximum + ' 초과');
    }
    if (t === 'array') {
      if (schema.minItems != null && data.length < schema.minItems) err('minItems ' + schema.minItems + ' 미만');
      if (schema.maxItems != null && data.length > schema.maxItems) err('maxItems ' + schema.maxItems + ' 초과');
      if (schema.items && !Array.isArray(schema.items)) data.forEach((x, i) => errs.push(...L.validate(schema.items, x, path + '[' + i + ']')));
    }
    if (t === 'object') {
      (schema.required || []).forEach((k) => { if (!(k in data)) err('필수 키 "' + k + '" 없음'); });
      const props = schema.properties || {};
      Object.keys(data).forEach((k) => {
        if (props[k]) errs.push(...L.validate(props[k], data[k], path + '.' + k));
        else if (schema.additionalProperties === false) err('허용되지 않은 키 "' + k + '"');
        else if (isObj(schema.additionalProperties)) errs.push(...L.validate(schema.additionalProperties, data[k], path + '.' + k));
      });
    }
    return errs;
  };

  /* ---------- 3. Cron ---------- */
  const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  const ALIAS = { '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *', '@monthly': '0 0 1 * *', '@weekly': '0 0 * * 0', '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@hourly': '0 * * * *' };
  const CRON_SPEC = [
    { name: 'minute', min: 0, max: 59 }, { name: 'hour', min: 0, max: 23 },
    { name: 'dom', min: 1, max: 31 }, { name: 'month', min: 1, max: 12, names: MONTHS, off: 1 },
    { name: 'dow', min: 0, max: 7, names: DAYS, off: 0 }
  ];
  function cronField(str, spec) {
    const vals = new Set(); let star = false;
    str.split(',').forEach((part) => {
      if (part === '') throw new Error(spec.name + ' 필드가 비어 있습니다');
      let [range, step] = part.split('/');
      if (part.split('/').length > 2) throw new Error(spec.name + ': 잘못된 형식 ' + part);
      const stepN = step === undefined ? 1 : Number(step);
      if (!Number.isInteger(stepN) || stepN < 1) throw new Error(spec.name + ': step 은 1 이상 정수');
      let lo, hi;
      const num = (x) => {
        if (spec.names) { const i = spec.names.indexOf(x.toUpperCase()); if (i >= 0) return i + spec.off; }
        if (!/^\d+$/.test(x)) throw new Error(spec.name + ': 숫자가 아님 "' + x + '"');
        return Number(x);
      };
      if (range === '*') { lo = spec.min; hi = spec.name === 'dow' ? 6 : spec.max; if (step === undefined) star = true; }
      else if (range.includes('-')) { const [a, b] = range.split('-'); lo = num(a); hi = num(b); }
      else { lo = num(range); hi = step !== undefined ? spec.max : lo; }
      if (lo < spec.min || hi > spec.max || lo > hi) throw new Error(spec.name + ': 범위 초과 (' + spec.min + '-' + spec.max + ') "' + part + '"');
      for (let v = lo; v <= hi; v += stepN) vals.add(spec.name === 'dow' && v === 7 ? 0 : v);
    });
    return { set: [...vals].sort((a, b) => a - b), star, raw: str };
  }
  L.parseCron = function (expr) {
    expr = String(expr).trim().replace(/\s+/g, ' ');
    if (ALIAS[expr.toLowerCase()]) expr = ALIAS[expr.toLowerCase()];
    const p = expr.split(' ');
    if (p.length !== 5) throw new Error('5개 필드(분 시 일 월 요일)가 필요합니다. 입력: ' + p.length + '개');
    const f = {}; CRON_SPEC.forEach((s, i) => { f[s.name] = cronField(p[i], s); });
    f.expr = expr; return f;
  };
  const KO_DOW = ['일', '월', '화', '수', '목', '금', '토'];
  const EN_DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const EN_MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function compress(set) { // [1,2,3,5] -> "1-3, 5"
    const out = []; let i = 0;
    while (i < set.length) { let j = i; while (j + 1 < set.length && set[j + 1] === set[j] + 1) j++; out.push(j - i >= 2 ? set[i] + '-' + set[j] : set.slice(i, j + 1).join(', ')); i = j + 1; }
    return out.join(', ');
  }
  const dowKo = (set) => { const out = []; let i = 0; while (i < set.length) { let j = i; while (j + 1 < set.length && set[j + 1] === set[j] + 1) j++; out.push(j - i >= 2 ? KO_DOW[set[i]] + '~' + KO_DOW[set[j]] : set.slice(i, j + 1).map((d) => KO_DOW[d]).join('·')); i = j + 1; } return out.join('·') + '요일'; };
  const pad2 = (n) => String(n).padStart(2, '0');
  L.explainCron = function (expr, lang) {
    lang = lang || 'ko'; const f = L.parseCron(expr); const ko = lang === 'ko';
    const stepOf = (raw) => { const m = /^\*\/(\d+)$/.exec(raw); return m ? Number(m[1]) : null; };
    let time;
    const mStep = stepOf(f.minute.raw), hStep = stepOf(f.hour.raw);
    if (f.minute.set.length === 1 && f.hour.set.length === 1) time = ko ? pad2(f.hour.set[0]) + ':' + pad2(f.minute.set[0]) + '에' : 'at ' + pad2(f.hour.set[0]) + ':' + pad2(f.minute.set[0]);
    else {
      let mp, hp;
      if (f.minute.star) mp = ko ? '매분' : 'every minute';
      else if (mStep) mp = ko ? mStep + '분마다' : 'every ' + mStep + ' minutes';
      else mp = ko ? '매시 ' + compress(f.minute.set) + '분에' : 'at minute ' + compress(f.minute.set);
      if (f.hour.star) hp = '';
      else if (hStep) hp = ko ? hStep + '시간마다' : 'every ' + hStep + ' hours';
      else hp = ko ? compress(f.hour.set) + '시 사이' : 'during hour ' + compress(f.hour.set);
      if (f.hour.set.length === 1 && !hStep) hp = ko ? f.hour.set[0] + '시 한 시간 동안' : 'during hour ' + f.hour.set[0];
      time = ko ? (hp ? hp + ' ' : '') + mp : mp + (hp ? ', ' + hp : '');
    }
    const parts = [];
    const monAll = f.month.set.length === 12;
    if (!monAll) parts.push(ko ? f.month.set.map((m) => m + '월').join(', ') : 'in ' + f.month.set.map((m) => EN_MON[m - 1]).join(', '));
    const domR = !f.dom.star, dowR = !f.dow.star;
    if (domR && dowR) parts.push(ko ? '매월 ' + compress(f.dom.set) + '일 또는 ' + dowKo(f.dow.set) : 'on day ' + compress(f.dom.set) + ' of the month or on ' + f.dow.set.map((d) => EN_DOW[d]).join(', '));
    else if (domR) parts.push(ko ? '매월 ' + compress(f.dom.set) + '일' : 'on day ' + compress(f.dom.set) + ' of the month');
    else if (dowR) parts.push(ko ? '매주 ' + dowKo(f.dow.set) : 'on ' + f.dow.set.map((d) => EN_DOW[d]).join(', '));
    else parts.push(ko ? '매일' : 'every day');
    return ko ? parts.join(' ') + ' ' + time + ' 실행' : 'Runs ' + time + ', ' + parts.join(', ');
  };
  L.nextRuns = function (expr, count, from, mode) {
    const f = L.parseCron(expr); count = count || 10; from = from || new Date(); mode = mode || 'local';
    const utc = mode === 'utc';
    const y0 = utc ? from.getUTCFullYear() : from.getFullYear(), mo0 = utc ? from.getUTCMonth() : from.getMonth(), d0 = utc ? from.getUTCDate() : from.getDate();
    const h0 = utc ? from.getUTCHours() : from.getHours(), mi0 = utc ? from.getUTCMinutes() : from.getMinutes();
    const startKey = Date.UTC(y0, mo0, d0, h0, mi0) + 60000; // 다음 분부터
    const out = []; const domR = !f.dom.star, dowR = !f.dow.star;
    const dayStart = Date.UTC(y0, mo0, d0);
    for (let n = 0; n < 366 * 8 && out.length < count; n++) {
      const dt = new Date(dayStart + n * 86400000);
      const y = dt.getUTCFullYear(), mo = dt.getUTCMonth(), d = dt.getUTCDate(), dow = dt.getUTCDay();
      if (!f.month.set.includes(mo + 1)) continue;
      const domOk = f.dom.set.includes(d), dowOk = f.dow.set.includes(dow);
      if (!(domR && dowR ? (domOk || dowOk) : (domOk && dowOk))) continue;
      for (const h of f.hour.set) for (const mi of f.minute.set) {
        if (Date.UTC(y, mo, d, h, mi) < startKey) continue;
        const when = utc ? new Date(Date.UTC(y, mo, d, h, mi)) : new Date(y, mo, d, h, mi);
        if (!utc && (when.getHours() !== h)) continue; // DST 공백 건너뜀
        out.push(when); if (out.length >= count) return out;
      }
    }
    return out;
  };

  /* ---------- 4. Regex ---------- */
  L.runRegex = function (pattern, flags, text, limit) {
    limit = limit || 2000;
    let re;
    try { re = new RegExp(pattern, flags.includes('g') ? flags : flags + 'g'); } catch (e) { return { ok: false, error: e.message, matches: [] }; }
    const matches = []; let m;
    while ((m = re.exec(text)) !== null && matches.length < limit) {
      matches.push({ index: m.index, end: m.index + m[0].length, text: m[0], groups: m.slice(1), named: m.groups ? Object.assign({}, m.groups) : {} });
      if (m[0] === '') re.lastIndex++;
      if (!flags.includes('g') && !flags.includes('y')) { break; }
    }
    return { ok: true, matches };
  };
  L.escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  L.highlight = function (text, matches) {
    let out = '', pos = 0, k = 0;
    matches.forEach((m) => {
      if (m.end <= m.index) return; // 빈 매치는 표시 생략
      out += L.escapeHtml(text.slice(pos, m.index)) + '<mark class="m' + (k++ % 2) + '">' + L.escapeHtml(text.slice(m.index, m.end)) + '</mark>';
      pos = m.end;
    });
    return out + L.escapeHtml(text.slice(pos));
  };
  L.regexReplace = function (pattern, flags, text, repl) {
    try { return { ok: true, result: text.replace(new RegExp(pattern, flags), repl) }; } catch (e) { return { ok: false, error: e.message }; }
  };

  /* ---------- 7. Base64 / URL / HTML (먼저 정의: JWT 가 사용) ---------- */
  L.b64encode = function (str, urlSafe) {
    const bytes = new TextEncoder().encode(str); let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    let s = btoa(bin);
    if (urlSafe) s = s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return s;
  };
  L.b64decode = function (s) {
    s = String(s).trim().replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw new Error('Base64 문자가 아닌 값이 있습니다');
    while (s.length % 4) s += '=';
    const bin = atob(s); const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  };
  L.urlEncode = (s, mode) => mode === 'full' ? encodeURI(s) : mode === 'form' ? encodeURIComponent(s).replace(/%20/g, '+') : encodeURIComponent(s);
  L.urlDecode = (s, mode) => decodeURIComponent(mode === 'form' ? s.replace(/\+/g, ' ') : s);
  L.htmlEncode = function (s, nonAscii) {
    let r = String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    if (nonAscii) r = r.replace(/[^\x00-\x7F]/gu, (c) => '&#' + c.codePointAt(0) + ';');
    return r;
  };
  const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®', hellip: '…', mdash: '—', ndash: '–', euro: '€', yen: '¥', pound: '£', trade: '™', laquo: '«', raquo: '»', middot: '·', times: '×' };
  L.htmlDecode = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') { const cp = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); try { return String.fromCodePoint(cp); } catch (_) { return m; } }
    return Object.prototype.hasOwnProperty.call(NAMED, e.toLowerCase()) ? NAMED[e.toLowerCase()] : m;
  });

  /* ---------- 5. JWT ---------- */
  L.decodeJwt = function (token, now) {
    const parts = String(token).trim().replace(/^Bearer\s+/i, '').split('.');
    if (parts.length < 2 || parts.length > 3) throw new Error('JWT 는 점(.)으로 구분된 2~3 조각이어야 합니다 (현재 ' + parts.length + '조각)');
    let header, payload;
    try { header = JSON.parse(L.b64decode(parts[0])); } catch (e) { throw new Error('Header 디코딩 실패: ' + e.message); }
    try { payload = JSON.parse(L.b64decode(parts[1])); } catch (e) { throw new Error('Payload 디코딩 실패: ' + e.message); }
    now = now == null ? Date.now() : now;
    const info = {}; const iso = (s) => new Date(s * 1000).toISOString();
    ['iat', 'nbf', 'exp'].forEach((k) => { if (typeof payload[k] === 'number') info[k] = iso(payload[k]); });
    let status = 'no-exp';
    if (typeof payload.exp === 'number') status = payload.exp * 1000 <= now ? 'expired' : 'valid';
    if (typeof payload.nbf === 'number' && payload.nbf * 1000 > now) status = 'not-yet';
    const remainSec = typeof payload.exp === 'number' ? Math.round(payload.exp - now / 1000) : null;
    return { header, payload, signature: parts[2] || '', info, status, remainSec, alg: header.alg };
  };
  L.humanDuration = function (sec, ko) {
    const neg = sec < 0; sec = Math.abs(Math.round(sec));
    const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    const u = ko ? ['일', '시간', '분', '초'] : ['d', 'h', 'm', 's'];
    const a = [[d, u[0]], [h, u[1]], [m, u[2]], [s, u[3]]].filter((x) => x[0]).slice(0, 3).map((x) => x[0] + (ko ? '' : '') + x[1]).join(' ');
    return (a || '0' + u[3]) + (neg ? (ko ? ' 전' : ' ago') : (ko ? ' 후' : ' left'));
  };

  /* ---------- 6. URL / UTM ---------- */
  L.parseUrl = function (input) {
    const u = new URL(input);
    const params = []; u.searchParams.forEach((v, k) => params.push([k, v]));
    return { origin: u.origin, path: u.pathname, hash: u.hash, params, base: u.origin + u.pathname };
  };
  L.buildUtm = function (url, utm, opts) {
    opts = opts || {};
    const u = new URL(url); const map = { source: 'utm_source', medium: 'utm_medium', campaign: 'utm_campaign', term: 'utm_term', content: 'utm_content', id: 'utm_id' };
    Object.keys(map).forEach((k) => {
      const v = utm[k] == null ? '' : String(utm[k]).trim();
      if (opts.lowercase) { /* 소문자 정규화는 값에만 */ }
      const val = opts.lowercase ? v.toLowerCase() : v;
      if (val) u.searchParams.set(map[k], opts.dashSpaces ? val.replace(/\s+/g, '-') : val); else u.searchParams.delete(map[k]);
    });
    return u.toString();
  };

  /* ---------- 8. Markdown table ---------- */
  function splitMdRow(line) {
    let s = line.trim(); if (s.startsWith('|')) s = s.slice(1); if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
    const cells = []; let cur = '';
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '\\' && s[i + 1] === '|') { cur += '|'; i++; } else if (s[i] === '|') { cells.push(cur.trim()); cur = ''; } else cur += s[i];
    }
    cells.push(cur.trim()); return cells;
  }
  L.mdToRows = function (md) {
    const lines = String(md).split(/\r?\n/).filter((l) => l.trim() && l.includes('|'));
    if (lines.length < 2) throw new Error('헤더 + 구분선(---) + 데이터 행이 필요합니다');
    const rows = lines.map(splitMdRow);
    if (!rows[1].every((c) => /^:?-{1,}:?$/.test(c))) throw new Error('두 번째 줄이 구분선(|---|---|)이 아닙니다');
    const align = rows[1].map((c) => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : c.startsWith(':') ? 'left' : ''));
    const body = [rows[0]].concat(rows.slice(2)); const n = rows[0].length;
    return { rows: body.map((r) => { const x = r.slice(0, n); while (x.length < n) x.push(''); return x; }), align };
  };
  L.rowsToMd = function (rows, align) {
    if (!rows.length) return '';
    const n = Math.max(...rows.map((r) => r.length)); align = align || [];
    const norm = rows.map((r) => { const x = r.map((c) => String(c == null ? '' : c).replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>')); while (x.length < n) x.push(''); return x; });
    const w = Array.from({ length: n }, (_, i) => Math.max(3, ...norm.map((r) => [...r[i]].length)));
    const line = (r) => '| ' + r.map((c, i) => c + ' '.repeat(w[i] - [...c].length)).join(' | ') + ' |';
    const sep = '| ' + w.map((x, i) => { const a = align[i]; const d = '-'.repeat(x); return a === 'center' ? ':' + d.slice(2) + ':' : a === 'right' ? d.slice(1) + ':' : a === 'left' ? ':' + d.slice(1) : d; }).join(' | ') + ' |';
    return [line(norm[0]), sep].concat(norm.slice(1).map(line)).join('\n');
  };
  L.rowsToHtml = function (rows, align) {
    align = align || []; const cell = (t, c, i) => '<' + t + (align[i] ? ' style="text-align:' + align[i] + '"' : '') + '>' + L.escapeHtml(c) + '</' + t + '>';
    return '<table>\n  <thead>\n    <tr>' + rows[0].map((c, i) => cell('th', c, i)).join('') + '</tr>\n  </thead>\n  <tbody>\n' +
      rows.slice(1).map((r) => '    <tr>' + r.map((c, i) => cell('td', c, i)).join('') + '</tr>').join('\n') + '\n  </tbody>\n</table>';
  };
  L.htmlToRows = function (html) {
    const rows = []; const trRe = /<tr[\s>][\s\S]*?<\/tr>/gi; let m;
    while ((m = trRe.exec(html))) {
      const cells = []; const cRe = /<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi; let c;
      while ((c = cRe.exec(m[0]))) cells.push(L.htmlDecode(c[1].replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).trim());
      if (cells.length) rows.push(cells);
    }
    if (!rows.length) throw new Error('<table> 의 <tr><td> 를 찾지 못했습니다');
    return rows;
  };

  /* ---------- 9. YAML (부분집합 순수 파서) ---------- */
  function stripComment(s) {
    let q = null;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === '\\' && q === '"') i++; else if (c === q) q = null; }
      else if (c === '"' || c === "'") { if (i === 0 || /[\s\[\{,:]/.test(s[i - 1])) q = c; }
      else if (c === '#' && (i === 0 || /\s/.test(s[i - 1]))) return s.slice(0, i).trimEnd();
    }
    return s;
  }
  function splitKey(t) {
    let q = null;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (q) { if (c === '\\' && q === '"') i++; else if (c === q) q = null; continue; }
      if ((c === '"' || c === "'") && i === 0) { q = c; continue; }
      if (c === ':' && (i === t.length - 1 || t[i + 1] === ' ')) {
        let k = t.slice(0, i).trim(); const rest = t.slice(i + 1).trim();
        if (/^".*"$/.test(k)) { try { k = JSON.parse(k); } catch (_) { k = k.slice(1, -1); } } else if (/^'.*'$/.test(k)) k = k.slice(1, -1).replace(/''/g, "'");
        return { key: k, rest };
      }
    }
    return null;
  }
  function yamlScalar(s) {
    s = s.trim();
    if (s[0] === '"') { try { return JSON.parse(s); } catch (_) { return s.replace(/^"|"$/g, ''); } }
    if (s[0] === "'") return s.replace(/^'|'$/g, '').replace(/''/g, "'");
    if (s[0] === '[' || s[0] === '{') { const r = parseFlow(s, 0); return r.v; }
    if (/^(null|Null|NULL|~)?$/.test(s)) return null;
    if (/^(true|True|TRUE)$/.test(s)) return true;
    if (/^(false|False|FALSE)$/.test(s)) return false;
    if (/^[-+]?(\d+)(\.\d+)?([eE][-+]?\d+)?$/.test(s) && !/^[-+]?0\d/.test(s)) return Number(s);
    if (/^0x[0-9a-fA-F]+$/.test(s)) return parseInt(s, 16);
    return s;
  }
  function parseFlow(s, i) {
    const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; };
    function val(inMap, stop) {
      ws();
      if (s[i] === '[') {
        i++; const arr = []; ws();
        while (s[i] !== ']') { if (i >= s.length) throw new Error('] 가 없습니다'); arr.push(val(false, ',]')); ws(); if (s[i] === ',') i++; ws(); }
        i++; return arr;
      }
      if (s[i] === '{') {
        i++; const o = {}; ws();
        while (s[i] !== '}') {
          if (i >= s.length) throw new Error('} 가 없습니다');
          const k = val(true, ':'); ws(); if (s[i] !== ':') throw new Error('flow map 에 : 가 없습니다'); i++;
          o[k] = val(false, ',}'); ws(); if (s[i] === ',') i++; ws();
        }
        i++; return o;
      }
      if (s[i] === '"' || s[i] === "'") {
        const q = s[i]; let j = i + 1;
        while (j < s.length && s[j] !== q) { if (q === '"' && s[j] === '\\') j++; else if (q === "'" && s[j] === "'" && s[j + 1] === "'") j++; j++; }
        const raw = s.slice(i, j + 1); i = j + 1; return yamlScalar(raw);
      }
      let j = i; while (j < s.length && !stop.includes(s[j])) j++;
      const raw = s.slice(i, j); i = j; return inMap ? raw.trim() : yamlScalar(raw);
    }
    const v = val(false, ',]}'); return { v, i };
  }
  L.yamlParse = function (src) {
    const raw = String(src).replace(/\r\n?/g, '\n').split('\n'); const E = [];
    raw.forEach((l, i) => {
      if (/^\s*(#.*)?$/.test(l) || /^---\s*$/.test(l) || /^\.\.\.\s*$/.test(l)) return;
      if (/^\s*\t/.test(l)) throw new Error('줄 ' + (i + 1) + ': 들여쓰기에 탭을 쓸 수 없습니다');
      const text = stripComment(l.trim()); if (!text) return;
      E.push({ indent: l.match(/^ */)[0].length, text, raw: i });
    });
    if (!E.length) return null;
    let pos = 0;
    const fail = (e, m) => { throw new Error('줄 ' + (e.raw + 1) + ': ' + m); };
    const isSeq = (t) => t === '-' || t.startsWith('- ');
    function blockScalar(head, parentIndent, rawIdx) {
      const style = head[0], chomp = head[1] || '';
      let j = rawIdx + 1, lines = [], base = null, last = rawIdx;
      for (; j < raw.length; j++) {
        const l = raw[j];
        if (l.trim() === '') { lines.push(''); continue; }
        const ind = l.match(/^ */)[0].length;
        if (ind <= parentIndent) break;
        if (base == null) base = ind;
        lines.push(l.slice(Math.min(base, ind))); last = j;
      }
      lines = lines.slice(0, last - rawIdx);
      while (lines.length && lines[lines.length - 1] === '') lines.pop();
      let text;
      if (style === '|') text = lines.join('\n');
      else { text = ''; lines.forEach((l, k) => { if (k === 0) text = l; else if (l === '') text += '\n'; else if (lines[k - 1] === '') text += l; else text += ' ' + l; }); }
      if (chomp !== '-') text += '\n';
      while (pos < E.length && E[pos].raw <= last) pos++;
      return text;
    }
    function value(rest, e, parentIndent) {
      if (/^[|>][+-]?$/.test(rest)) return blockScalar(rest, parentIndent, e.raw);
      return yamlScalar(rest);
    }
    function block(indent) { const e = E[pos]; return isSeq(e.text) ? seq(indent) : map(indent); }
    function seq(indent) {
      const out = [];
      while (pos < E.length && E[pos].indent === indent && isSeq(E[pos].text)) {
        const e = E[pos]; const rest = e.text.slice(1).trim();
        if (rest === '') { pos++; out.push(pos < E.length && E[pos].indent > indent ? block(E[pos].indent) : null); }
        else if (isSeq(rest) || splitKey(rest)) {
          const off = e.text.length - rest.length; E[pos] = { indent: indent + off, text: rest, raw: e.raw };
          out.push(block(indent + off));
        } else { pos++; out.push(value(rest, e, indent)); }
      }
      if (pos < E.length && E[pos].indent > indent) fail(E[pos], '들여쓰기가 맞지 않습니다');
      return out;
    }
    function map(indent) {
      const out = {};
      while (pos < E.length && E[pos].indent === indent && !isSeq(E[pos].text)) {
        const e = E[pos]; const kv = splitKey(e.text);
        if (!kv) fail(e, '"key: value" 형식이 아닙니다 → ' + e.text);
        pos++;
        if (kv.rest === '') {
          const n = E[pos];
          if (n && (n.indent > indent || (n.indent === indent && isSeq(n.text)))) out[kv.key] = n.indent > indent ? block(n.indent) : seq(indent);
          else out[kv.key] = null;
        } else out[kv.key] = value(kv.rest, e, indent);
      }
      if (pos < E.length && E[pos].indent > indent) fail(E[pos], '들여쓰기가 맞지 않습니다');
      return out;
    }
    const first = E[0];
    if (!isSeq(first.text) && !splitKey(first.text)) { pos = 1; return yamlScalar(first.text); }
    const res = block(first.indent);
    if (pos < E.length) fail(E[pos], '해석하지 못한 줄입니다 (들여쓰기 확인)');
    return res;
  };
  function yamlStr(s) {
    if (s === '' || /^(null|true|false|yes|no|on|off|~)$/i.test(s) || /^[-+]?(\d[\d_]*)(\.\d+)?([eE][-+]?\d+)?$/.test(s) || /^0x/i.test(s)) return JSON.stringify(s);
    if (/^[\s\-?:,\[\]{}#&*!|>'"%@`]/.test(s) && !/^-[^\s\-]/.test(s) || /:\s|\s#|\s$|:$/.test(s) || /[\n\r\t]/.test(s)) return JSON.stringify(s);
    return s;
  }
  function yamlInline(v) {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'string') return yamlStr(v);
    if (Array.isArray(v) && !v.length) return '[]';
    if (isObj(v) && !Object.keys(v).length) return '{}';
    return String(v);
  }
  const yamlKey = (k) => (/^[A-Za-z_][\w.\-\/]*$/.test(k) && !/^(null|true|false|yes|no|on|off)$/i.test(k)) ? k : JSON.stringify(k);
  const nonEmptyColl = (v) => (Array.isArray(v) && v.length) || (isObj(v) && Object.keys(v).length);
  function dumpLines(v, ind) {
    const pad = ' '.repeat(ind), out = [];
    if (Array.isArray(v) && v.length) {
      v.forEach((it) => {
        if (nonEmptyColl(it)) { const sub = dumpLines(it, ind + 2); sub[0] = pad + '- ' + sub[0].slice(ind + 2); out.push(...sub); }
        else out.push(pad + '- ' + yamlInline(it));
      });
      return out;
    }
    if (isObj(v) && Object.keys(v).length) {
      Object.keys(v).forEach((k) => {
        if (nonEmptyColl(v[k])) { out.push(pad + yamlKey(k) + ':'); out.push(...dumpLines(v[k], ind + 2)); }
        else out.push(pad + yamlKey(k) + ': ' + yamlInline(v[k]));
      });
      return out;
    }
    return [pad + yamlInline(v)];
  }
  L.yamlDump = (v) => dumpLines(v, 0).join('\n') + '\n';
  L.yamlToJson = (src, space) => JSON.stringify(L.yamlParse(src), null, space == null ? 2 : space);
  L.jsonToYaml = (src) => L.yamlDump(typeof src === 'string' ? JSON.parse(src) : src);

  /* ---------- 10. Diff ---------- */
  L.sortKeys = (v) => Array.isArray(v) ? v.map(L.sortKeys) : isObj(v) ? Object.keys(v).sort().reduce((o, k) => { o[k] = L.sortKeys(v[k]); return o; }, {}) : v;
  L.normalizeJson = (s, sort) => { const v = JSON.parse(s); return JSON.stringify(sort ? L.sortKeys(v) : v, null, 2); };
  L.lineDiff = function (a, b, opts) {
    opts = opts || {};
    const split = (s) => (s === '' ? [] : String(s).replace(/\r\n?/g, '\n').split('\n'));
    const A = split(a), B = split(b);
    const key = (s) => { let k = s; if (opts.ignoreWhitespace) k = k.replace(/\s+/g, ' ').trim(); if (opts.ignoreCase) k = k.toLowerCase(); return k; };
    let s = 0; while (s < A.length && s < B.length && key(A[s]) === key(B[s])) s++;
    let ea = A.length, eb = B.length; while (ea > s && eb > s && key(A[ea - 1]) === key(B[eb - 1])) { ea--; eb--; }
    const a2 = A.slice(s, ea), b2 = B.slice(s, eb); const n = a2.length, m = b2.length;
    if (n * m > 4e6) throw new Error('입력이 너무 큽니다 (변경 구간 ' + n + '×' + m + ' 줄). 나눠서 비교하세요.');
    const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = key(a2[i]) === key(b2[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    const ops = []; for (let i = 0; i < s; i++) ops.push({ t: '=', v: A[i] });
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (key(a2[i]) === key(b2[j])) { ops.push({ t: '=', v: a2[i] }); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) ops.push({ t: '-', v: a2[i++] });
      else ops.push({ t: '+', v: b2[j++] });
    }
    while (i < n) ops.push({ t: '-', v: a2[i++] }); while (j < m) ops.push({ t: '+', v: b2[j++] });
    for (let k = ea; k < A.length; k++) ops.push({ t: '=', v: A[k] });
    const stat = { added: 0, removed: 0, same: 0 }; ops.forEach((o) => { stat[o.t === '+' ? 'added' : o.t === '-' ? 'removed' : 'same']++; });
    return { ops, stat };
  };
  L.diffToUnified = (ops) => ops.map((o) => (o.t === '=' ? '  ' : o.t + ' ') + o.v).join('\n');

  /* ---------- 11. UUID / ULID / NanoID ---------- */
  const rnd = (n) => { const b = new Uint8Array(n); (globalThis.crypto || self.crypto).getRandomValues(b); return b; };
  L.uuidv4 = function () {
    const b = rnd(16); b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  };
  L.uuidv7 = function (now) {
    const b = rnd(16); let t = now == null ? Date.now() : now;
    for (let i = 5; i >= 0; i--) { b[i] = t % 256; t = Math.floor(t / 256); }
    b[6] = (b[6] & 0x0f) | 0x70; b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  };
  const CROCK = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  L.ulid = function (now) {
    let t = now == null ? Date.now() : now, ts = '';
    for (let i = 0; i < 10; i++) { ts = CROCK[t % 32] + ts; t = Math.floor(t / 32); }
    const r = rnd(16); let rs = ''; for (let i = 0; i < 16; i++) rs += CROCK[r[i] % 32]; // 256%32==0 → 편향 없음
    return ts + rs;
  };
  L.ulidTime = (id) => { let t = 0; for (let i = 0; i < 10; i++) t = t * 32 + CROCK.indexOf(id[i]); return t; };
  const NANO = 'useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict';
  L.nanoid = function (size, alphabet) {
    size = size || 21; alphabet = alphabet || NANO;
    const n = alphabet.length; if (n < 2 || n > 256) throw new Error('alphabet 길이는 2~256');
    const mask = (2 << (31 - Math.clz32((n - 1) | 1))) - 1; let id = '';
    while (id.length < size) { const b = rnd(Math.ceil(1.6 * mask * (size - id.length) / n)); for (let i = 0; i < b.length && id.length < size; i++) { const c = alphabet[b[i] & mask]; if (c) id += c; } }
    return id;
  };

  /* ---------- 12. cURL → fetch / requests ---------- */
  L.shellSplit = function (s) {
    s = String(s).replace(/\\\r?\n/g, ' ').replace(/\^\r?\n/g, ' ');
    const t = []; let cur = '', has = false, i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { if (has) { t.push(cur); cur = ''; has = false; } i++; continue; }
      has = true;
      if (c === "'") { const j = s.indexOf("'", i + 1); if (j < 0) throw new Error("작은따옴표 ' 가 닫히지 않았습니다"); cur += s.slice(i + 1, j); i = j + 1; }
      else if (c === '$' && s[i + 1] === "'") {
        let j = i + 2, v = ''; while (j < s.length && s[j] !== "'") { if (s[j] === '\\') { const n = s[j + 1]; v += n === 'n' ? '\n' : n === 't' ? '\t' : n === 'r' ? '\r' : n; j += 2; } else v += s[j++]; }
        cur += v; i = j + 1;
      }
      else if (c === '"') {
        let j = i + 1, v = ''; while (j < s.length && s[j] !== '"') { if (s[j] === '\\' && '"\\$`'.includes(s[j + 1])) { v += s[j + 1]; j += 2; } else v += s[j++]; }
        if (j >= s.length) throw new Error('큰따옴표 " 가 닫히지 않았습니다'); cur += v; i = j + 1;
      }
      else if (c === '\\' && i + 1 < s.length) { cur += s[i + 1]; i += 2; }
      else { cur += c; i++; }
    }
    if (has) t.push(cur); return t;
  };
  L.parseCurl = function (cmd) {
    const tok = L.shellSplit(cmd.trim());
    if (!tok.length || tok[0] !== 'curl') throw new Error('명령은 curl 로 시작해야 합니다');
    const r = { method: null, url: null, headers: [], data: [], form: [], user: null, json: false, get: false, cookie: null };
    const takes = { '-X': 'method', '--request': 'method', '-H': 'header', '--header': 'header', '-d': 'data', '--data': 'data', '--data-raw': 'data', '--data-binary': 'data', '--data-ascii': 'data', '--data-urlencode': 'data', '--json': 'json', '-u': 'user', '--user': 'user', '-F': 'form', '--form': 'form', '--url': 'url', '-b': 'cookie', '--cookie': 'cookie', '-A': 'ua', '--user-agent': 'ua', '-e': 'referer', '--referer': 'referer' };
    for (let i = 1; i < tok.length; i++) {
      let a = tok[i], val;
      if (a.startsWith('--') && a.includes('=')) { val = a.slice(a.indexOf('=') + 1); a = a.slice(0, a.indexOf('=')); }
      else if (/^-[XHduFbAe].+/.test(a) && !a.startsWith('--')) { val = a.slice(2); a = a.slice(0, 2); }
      const kind = takes[a];
      if (kind) {
        if (val === undefined) { val = tok[++i]; if (val === undefined) throw new Error(a + ' 뒤에 값이 없습니다'); }
        if (kind === 'method') r.method = val.toUpperCase();
        else if (kind === 'header') { const k = val.indexOf(':'); if (k > 0) r.headers.push([val.slice(0, k).trim(), val.slice(k + 1).trim()]); }
        else if (kind === 'data') r.data.push(val);
        else if (kind === 'json') { r.data.push(val); r.json = true; }
        else if (kind === 'user') r.user = val;
        else if (kind === 'form') { const k = val.indexOf('='); r.form.push([val.slice(0, k), val.slice(k + 1)]); }
        else if (kind === 'url') r.url = val;
        else if (kind === 'cookie') r.cookie = val;
        else if (kind === 'ua') r.headers.push(['User-Agent', val]);
        else if (kind === 'referer') r.headers.push(['Referer', val]);
      } else if (a === '-G' || a === '--get') r.get = true;
      else if (a.startsWith('-')) { /* -L -s -k --compressed 등 무시 */ }
      else if (!r.url) r.url = a;
    }
    if (!r.url) throw new Error('URL 을 찾지 못했습니다');
    if (r.json) { if (!r.headers.some((h) => h[0].toLowerCase() === 'content-type')) r.headers.push(['Content-Type', 'application/json']); if (!r.headers.some((h) => h[0].toLowerCase() === 'accept')) r.headers.push(['Accept', 'application/json']); }
    if (r.cookie) r.headers.push(['Cookie', r.cookie]);
    r.body = r.data.length ? r.data.join('&') : null;
    if (r.get && r.body) { r.url += (r.url.includes('?') ? '&' : '?') + r.body; r.body = null; }
    if (!r.method) r.method = (r.body != null || r.form.length) ? 'POST' : 'GET';
    return r;
  };
  const ctype = (r) => { const h = r.headers.find((x) => x[0].toLowerCase() === 'content-type'); return h ? h[1].toLowerCase() : ''; };
  const tryJson = (s) => { try { const v = JSON.parse(s); return typeof v === 'object' && v !== null ? v : undefined; } catch (_) { return undefined; } };
  L.curlToFetch = function (cmd) {
    const r = typeof cmd === 'string' ? L.parseCurl(cmd) : cmd; const headers = r.headers.slice();
    if (r.user) headers.push(['Authorization', 'Basic ' + L.b64encode(r.user)]);
    const lines = []; const opt = [];
    if (r.method !== 'GET') opt.push('  method: ' + JSON.stringify(r.method));
    if (headers.length) opt.push('  headers: {\n' + headers.map((h) => '    ' + JSON.stringify(h[0]) + ': ' + JSON.stringify(h[1])).join(',\n') + '\n  }');
    let pre = '';
    if (r.form.length) { pre = 'const form = new FormData();\n' + r.form.map((f) => 'form.append(' + JSON.stringify(f[0]) + ', ' + JSON.stringify(f[1]) + ');').join('\n') + '\n\n'; opt.push('  body: form'); }
    else if (r.body != null) {
      const j = ctype(r).includes('json') ? tryJson(r.body) : undefined;
      opt.push('  body: ' + (j !== undefined ? 'JSON.stringify(' + JSON.stringify(j, null, 2).replace(/\n/g, '\n  ') + ')' : JSON.stringify(r.body)));
    }
    lines.push(pre + 'const res = await fetch(' + JSON.stringify(r.url) + (opt.length ? ', {\n' + opt.join(',\n') + '\n}' : '') + ');');
    lines.push('if (!res.ok) throw new Error(`HTTP ${res.status}`);');
    lines.push('const data = await res.json(); // 텍스트면 res.text()');
    lines.push('console.log(data);');
    return lines.join('\n');
  };
  const pyVal = (v, ind) => {
    const p = '    '.repeat(ind + 1), e = '    '.repeat(ind);
    if (v === null) return 'None'; if (v === true) return 'True'; if (v === false) return 'False';
    if (typeof v === 'number') return String(v); if (typeof v === 'string') return JSON.stringify(v);
    if (Array.isArray(v)) return v.length ? '[\n' + v.map((x) => p + pyVal(x, ind + 1)).join(',\n') + '\n' + e + ']' : '[]';
    const ks = Object.keys(v); return ks.length ? '{\n' + ks.map((k) => p + JSON.stringify(k) + ': ' + pyVal(v[k], ind + 1)).join(',\n') + '\n' + e + '}' : '{}';
  };
  L.curlToPython = function (cmd) {
    const r = typeof cmd === 'string' ? L.parseCurl(cmd) : cmd; const out = ['import requests', ''];
    const args = [JSON.stringify(r.url)]; const m = r.method.toLowerCase();
    const std = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'].includes(m);
    if (r.headers.length) { out.push('headers = {\n' + r.headers.map((h) => '    ' + JSON.stringify(h[0]) + ': ' + JSON.stringify(h[1])).join(',\n') + '\n}'); args.push('headers=headers'); }
    if (r.form.length) {
      const files = r.form.filter((f) => f[1].startsWith('@')), fields = r.form.filter((f) => !f[1].startsWith('@'));
      if (fields.length) { out.push('data = {\n' + fields.map((f) => '    ' + JSON.stringify(f[0]) + ': ' + JSON.stringify(f[1])).join(',\n') + '\n}'); args.push('data=data'); }
      if (files.length) { out.push('files = {\n' + files.map((f) => '    ' + JSON.stringify(f[0]) + ': open(' + JSON.stringify(f[1].slice(1)) + ', "rb")').join(',\n') + '\n}'); args.push('files=files'); }
    } else if (r.body != null) {
      const j = ctype(r).includes('json') ? tryJson(r.body) : undefined;
      if (j !== undefined) { out.push('payload = ' + pyVal(j, 0)); args.push('json=payload'); }
      else { out.push('data = ' + JSON.stringify(r.body)); args.push('data=data'); }
    }
    if (r.user) { const k = r.user.indexOf(':'); args.push('auth=(' + JSON.stringify(k < 0 ? r.user : r.user.slice(0, k)) + ', ' + JSON.stringify(k < 0 ? '' : r.user.slice(k + 1)) + ')'); }
    args.push('timeout=30');
    out.push('', std ? 'response = requests.' + m + '(' + args.join(', ') + ')' : 'response = requests.request(' + JSON.stringify(r.method) + ', ' + args.join(', ') + ')');
    out.push('response.raise_for_status()', 'print(response.json())  # 텍스트면 response.text');
    return out.join('\n');
  };

  return L;
});
