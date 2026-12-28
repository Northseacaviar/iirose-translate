// 单测：把插件源码里 // #region CORE 段抽出来，在 Node vm 里跑真实源码（不复制实现）。
// 用法：node tests/core.test.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = path.join(__dirname, '..', 'src', 'iirose-translate.js');

const EXPORTS = ['defaultConf', 'normalizeConf', 'isValidLang', 'isProvider', 'langName', 'providerName',
  'posOf', 'cleanChatText', 'cleanText', 'detectLang', 'baseLang', 'shouldTranslate', 'chunkText',
  'mymemoryUrl', 'parseMyMemory', 'googleUrl', 'parseGoogle', 'llmEndpoint', 'llmBody', 'parseLlm',
  'cacheKey', 'latinDetect', 'LANGS', 'PROVIDERS', 'LATIN_LANGS', 'CONF_VERSION', 'I18N', 't'];

function loadCore() {
  const src = fs.readFileSync(SRC, 'utf8');
  const m = src.match(/\/\/ #region CORE([\s\S]*?)\/\/ #endregion/);
  if (!m) { console.error('未找到 // #region CORE 段'); process.exit(1); }
  const sandbox = { console, Date, JSON, Object, Array, String, Number, RegExp, Math };
  vm.createContext(sandbox);
  vm.runInContext(m[1] + '\n__exp = {' + EXPORTS.join(',') + '};', sandbox);
  const L = sandbox.__exp;
  const missing = EXPORTS.filter((n) => !(n in L));
  if (missing.length) { console.error('CORE 导出缺失:', missing.join(', ')); process.exit(1); }
  return L;
}

function loadStorage(opts) {
  const src = fs.readFileSync(SRC, 'utf8');
  const m = src.match(/\/\/ #region STORAGE([\s\S]*?)\/\/ #endregion/);
  if (!m) { console.error('未找到 // #region STORAGE 段'); process.exit(1); }
  const sandbox = { console: { warn() {}, log() {}, error() {} }, Date, JSON, Object, Array, String, Number, RegExp, Math,
    STORE_KEY: 'iirose_translate_v1', TAG: '[翻译]', VERSION: '9.9.9', VERSION_CODE: 99 };
  if (opts && opts.Ext) sandbox.Ext = opts.Ext;
  if (opts && opts.localStorage) sandbox.localStorage = opts.localStorage;
  vm.createContext(sandbox);
  vm.runInContext(m[1] + '\n__exp = { PKG_META, PKG_NAME, storageRead, storageWrite, storageRemove, storageText, storageMode, storageLabel };', sandbox);
  return sandbox.__exp;
}

function fakeLocal() {
  const data = {}; const calls = { get: 0, set: 0, remove: 0 };
  return {
    data, calls,
    getItem(k) { calls.get++; return k in data ? data[k] : null; },
    setItem(k, v) { calls.set++; data[k] = String(v); },
    removeItem(k) { calls.remove++; delete data[k]; },
  };
}
function fakeExt(opts) {
  const rec = { installs: [], settings: {}, removes: [] };
  const o = opts || {};
  const instance = {
    settings(k, v) {
      if (v === undefined) { if (o.readThrows) throw new Error('read boom'); return k in rec.settings ? rec.settings[k] : undefined; }
      if (o.writeThrows) throw new Error('write boom');
      rec.settings[k] = v; return v;
    },
    removeSettings(k) { rec.removes.push(k); delete rec.settings[k]; },
  };
  return {
    Ext: { Service: { install(name, meta) { rec.installs.push({ name, meta }); return instance; } } },
    rec,
  };
}

let pass = 0, fail = 0; const failures = [];
function t(name, fn) {
  try { fn(); pass++; console.log('ok   ' + name); }
  catch (e) { fail++; failures.push(name + ' → ' + (e && e.message || e)); console.log('FAIL ' + name + ' → ' + (e && e.message || e)); }
}
function eq(a, b, msg) { if (a !== b) throw new Error((msg || '') + ' 期望 ' + JSON.stringify(b) + ' 实际 ' + JSON.stringify(a)); }
function ok(v, msg) { if (!v) throw new Error(msg || '断言失败'); }

const L = loadCore();

/* ---------------- 配置 ---------------- */
t('defaultConf：默认开启、母语简体中文、源 mymemory', () => {
  const c = L.defaultConf();
  eq(c.enabled, true); eq(c.target, 'zh-CN'); eq(c.provider, 'mymemory');
  eq(c.confVersion, L.CONF_VERSION);
});
t('normalizeConf：白名单字段，非法值回默认，超长字段截断', () => {
  const c = L.normalizeConf({ enabled: false, target: 'xx', provider: 'bogus', llmBase: 'a'.repeat(900), llmKey: 123, llmModel: 'm', fab: { left: '10', top: 20.4 }, panel: { left: 'x' } });
  eq(c.enabled, false); eq(c.target, 'zh-CN'); eq(c.provider, 'mymemory');
  eq(c.llmBase.length, 500); eq(c.llmKey, ''); eq(c.llmModel, 'm');
  eq(c.fab.left, 10); eq(c.fab.top, 20); eq(c.panel, null);
  eq(L.normalizeConf(null).target, 'zh-CN');
});
t('isValidLang / isProvider / langName / providerName', () => {
  eq(L.isValidLang('zh-TW'), true); eq(L.isValidLang('xx'), false);
  eq(L.isProvider('llm'), true); eq(L.isProvider('google'), true); eq(L.isProvider('bogus'), false);
  eq(L.langName('ja'), '日本語'); eq(L.providerName('mymemory'), 'MyMemory（免费）');
});

/* ---------------- 文本清理 / 分块 ---------------- */
t('cleanText：去 URL、压空白、去零宽字符', () => {
  eq(L.cleanText('  hello\u200b   world  '), 'hello world');
  eq(L.cleanText('看这个 https://example.com/a?b=1 很好'), '看这个 很好');
  eq(L.cleanText(null), '');
});
t('cleanChatText：保留行与空行，统一换行符，单行与多行不共用缓存', () => {
  const text = L.cleanChatText('  Hello   there \r\n \t\r\nGood\u200b\tmorning\rBye  ');
  eq(text, 'Hello there\n\nGood morning\nBye');
  const cfg = L.defaultConf();
  ok(L.cacheKey(cfg, text) !== L.cacheKey(cfg, text.replace(/\n+/g, ' ')));
});
t('chunkText：短文不切，长文切到 ≤ max，拼回内容不丢', () => {
  eq(L.chunkText('短句', 450).length, 1);
  const s = 'Hello world. '.repeat(60).trim();
  const parts = L.chunkText(s, 450);
  ok(parts.length > 1, '长文应切块');
  parts.forEach((p) => ok(p.length <= 450, '块长 ' + p.length));
  eq(parts.join(' ').replace(/\s+/g, ' ').trim(), s.replace(/\s+/g, ' ').trim());
});

/* ---------------- 语种识别 ---------------- */
t('detectLang：各文字系统', () => {
  eq(L.detectLang('你好世界'), 'zh');
  eq(L.detectLang('こんにちは'), 'ja');
  eq(L.detectLang('안녕하세요'), 'ko');
  eq(L.detectLang('Привет всем'), 'ru');
  eq(L.detectLang('مرحبا'), 'ar');
  eq(L.detectLang('สวัสดี'), 'th');
  eq(L.detectLang('हैलो दोस्त'), 'hi');
  eq(L.detectLang('12345 !!!'), null);
  eq(L.detectLang('😀😀'), null);
});
t('detectLang：拉丁语系按常用词区分', () => {
  eq(L.detectLang('Hello, how are you?'), 'en');
  eq(L.detectLang('Bonjour tout le monde, merci beaucoup'), 'fr');
  eq(L.detectLang('Guten Morgen, ich habe eine Frage'), 'de');
  eq(L.detectLang('Hola amigos, gracias por todo'), 'es');
  eq(L.detectLang('Olá, obrigado pela ajuda'), 'pt');
  eq(L.detectLang('Ciao, grazie mille'), 'it');
  eq(L.detectLang('Xin chào bạn, cảm ơn'), 'vi');
});
t('detectLang：混语消息按语言单位最多者判', () => {
  eq(L.detectLang('你好 hello'), 'zh');                // 汉字 2 单位 > 英文 1 词（原按字母会误判成拉丁）
  eq(L.detectLang('你好世界你好 hello'), 'zh');        // 汉字 6 > 英文 1 词
  eq(L.detectLang('hello 你好世界你好'), 'zh');        // 位置无关
  eq(L.detectLang('配置key的时候让dsh给你弹api的配置文件，你填key进去就好了'), 'zh');
  eq(L.detectLang('github就有发行版'), 'zh');          // 一个长单词不该顶掉一串汉字
  eq(L.detectLang('Привет друзья hi'), 'ru');          // 俄语 2 词 > 英语 1 词
  eq(L.detectLang('你好 hello world how are you'), 'en');  // 英文 5 词 > 汉字 2
});
t('混语：按整条消息判定，短语、链接和标点不干扰主语言', () => {
  eq(L.shouldTranslate('github就有发行版', 'zh-CN'), false);
  eq(L.shouldTranslate('github就有发行版', 'en'), true);
  eq(L.shouldTranslate('你好\nHello how are you', 'zh-CN'), true);
  eq(L.shouldTranslate('Hello how are you\n你好', 'en'), false);
  eq(L.shouldTranslate('看这里\nhttps://example.com/hello/how/are/you', 'zh-CN'), false);
  eq(L.detectLang('你好 I’m here'), 'zh'); // 2 字与 2 词持平，沿用原优先级
  eq(L.detectLang('中文・github'), 'zh');
  eq(L.detectLang('日本語です github'), 'ja');
  eq(L.detectLang('你好 Здравствуйте'), 'zh');
  eq(L.detectLang('你好 Καλημέρα'), 'zh');
  eq(L.detectLang('× ÷ ・'), null);
});
t('shouldTranslate：同母语跳过、异语言翻译、无字母跳过', () => {
  eq(L.shouldTranslate('你好', 'zh-CN'), false);
  eq(L.shouldTranslate('你好', 'zh-TW'), false);
  eq(L.shouldTranslate('Hello world', 'zh-CN'), true);
  eq(L.shouldTranslate('こんにちは', 'zh-CN'), true);
  eq(L.shouldTranslate('Hello world', 'en'), false);
  eq(L.shouldTranslate('Hello world', 'ja'), true);
  eq(L.shouldTranslate('Bonjour tout le monde', 'en'), true);
  eq(L.shouldTranslate('2333', 'zh-CN'), false);
  eq(L.shouldTranslate('ok', 'en'), false);          // 拉丁短词认不准语种：母语是拉丁语系就不翻
  eq(L.shouldTranslate('ok', 'zh-CN'), true);
  eq(L.shouldTranslate('😀😀', 'zh-CN'), false);
  eq(L.shouldTranslate('https://example.com', 'zh-CN'), false);
});

/* ---------------- MyMemory ---------------- */
t('mymemoryUrl：编码正确、带 autodetect|目标', () => {
  const u = L.mymemoryUrl('Hello world', 'zh-CN');
  ok(u.indexOf('https://api.mymemory.translated.net/get?q=Hello%20world') === 0, u);
  ok(u.indexOf('langpair=autodetect%7Czh-CN') > 0, 'langpair 应编码为 autodetect|zh-CN：' + u);
});
t('parseMyMemory：成功 / 识别出同语种 / 额度用完 / 非 200', () => {
  const okr = L.parseMyMemory({ responseStatus: 200, responseData: { translatedText: '你好世界', detectedLanguage: 'en' } }, 'zh-CN');
  eq(okr.ok, true); eq(okr.text, '你好世界'); eq(okr.detected, 'en');
  const same = L.parseMyMemory({ responseStatus: 200, responseData: { translatedText: 'Hello', detectedLanguage: 'en' } }, 'en');
  eq(same.ok, true); eq(same.same, true); eq(same.text, '');
  const quota = L.parseMyMemory({ responseStatus: 200, quotaFinished: true, responseData: { translatedText: 'x' } }, 'zh-CN');
  eq(quota.ok, false); ok(/额度/.test(quota.error), quota.error);
  const warn = L.parseMyMemory({ responseStatus: 200, responseData: { translatedText: 'MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS' } }, 'zh-CN');
  eq(warn.ok, false);
  const bad = L.parseMyMemory({ responseStatus: 403, responseData: { responseDetails: 'NO QUERY SPECIFIED' } }, 'zh-CN');
  eq(bad.ok, false); ok(/NO QUERY/.test(bad.error), bad.error);
  eq(L.parseMyMemory('not json', 'zh-CN').ok, false);
});
t('MyMemory 真机返回样本能解析', () => {
  const sample = { responseData: { translatedText: '你好世界', match: 1, detectedLanguage: 'en' }, quotaFinished: false, responseStatus: 200 };
  const r = L.parseMyMemory(JSON.stringify(sample), 'zh-CN');
  eq(r.ok, true); eq(r.text, '你好世界');
});

/* ---------------- Google ---------------- */
t('googleUrl：带 tl 与 q', () => {
  const u = L.googleUrl('Hello world', 'ja');
  ok(u.indexOf('translate.googleapis.com/translate_a/single') > 0);
  ok(u.indexOf('tl=ja') > 0 && u.indexOf('q=Hello%20world') > 0, u);
});
t('parseGoogle：拼接多段、识别语种、失败形状', () => {
  const j = [[['你好世界', 'Hello world', null, null, 10], ['大家好', 'everyone', null, null, 10]], null, 'en'];
  const r = L.parseGoogle(j, 'zh-CN');
  eq(r.ok, true); eq(r.text, '你好世界大家好'); eq(r.detected, 'en');
  const same = L.parseGoogle([[['Hello', 'Bonjour', null, null, 1]], null, 'en'], 'en');
  eq(same.ok, true); eq(same.same, true);
  eq(L.parseGoogle({}, 'zh-CN').ok, false);
  eq(L.parseGoogle('not json', 'zh-CN').ok, false);
});

/* ---------------- LLM ---------------- */
t('llmEndpoint：补 /v1/chat/completions 与已带路径', () => {
  eq(L.llmEndpoint('https://api.deepseek.com/v1'), 'https://api.deepseek.com/v1/chat/completions');
  eq(L.llmEndpoint('https://api.deepseek.com/v1/'), 'https://api.deepseek.com/v1/chat/completions');
  eq(L.llmEndpoint('https://api.deepseek.com'), 'https://api.deepseek.com/v1/chat/completions');
  eq(L.llmEndpoint('https://x.com/v1/chat/completions'), 'https://x.com/v1/chat/completions');
  eq(L.llmEndpoint(''), '');
});
t('llmBody：模型、目标语言、__SAME__ 约定', () => {
  const b = JSON.parse(L.llmBody('Hello', 'zh-CN', 'deepseek-chat'));
  eq(b.model, 'deepseek-chat'); eq(b.temperature, 0);
  ok(/简体中文/.test(b.messages[0].content), b.messages[0].content);
  eq(b.messages[1].content, 'Hello');
  ok(/__SAME__/.test(b.messages[0].content));
});
t('parseLlm：正常 / __SAME__ / 错误 / 空', () => {
  const r = L.parseLlm({ choices: [{ message: { content: '“你好世界”' } }] });
  eq(r.ok, true); eq(r.text, '你好世界');
  const s = L.parseLlm({ choices: [{ message: { content: '__SAME__' } }] });
  eq(s.ok, true); eq(s.same, true);
  const e = L.parseLlm({ error: { message: 'invalid api key' } });
  eq(e.ok, false); ok(/invalid api key/.test(e.error), e.error);
  eq(L.parseLlm({ choices: [] }).ok, false);
});

/* ---------------- 缓存键 ---------------- */
t('cacheKey：换 provider 或 target 会失效', () => {
  const a = L.cacheKey({ provider: 'mymemory', target: 'zh-CN' }, 'hi');
  const b = L.cacheKey({ provider: 'google', target: 'zh-CN' }, 'hi');
  const c = L.cacheKey({ provider: 'mymemory', target: 'ja' }, 'hi');
  ok(a !== b && a !== c && b !== c);
  eq(a, L.cacheKey({ provider: 'mymemory', target: 'zh-CN' }, 'hi'));
});

/* ---------------- 界面语言 ---------------- */
t('I18N：14 种母语都有完整文案，键集合与 zh-CN 一致', () => {
  const keys = Object.keys(L.I18N['zh-CN']).sort();
  L.LANGS.forEach((lg) => {
    ok(L.I18N[lg.code], '缺 ' + lg.code + ' 的界面文案');
    eq(JSON.stringify(Object.keys(L.I18N[lg.code]).sort()), JSON.stringify(keys), lg.code + ' 键集合不一致');
    keys.forEach((k) => ok(typeof L.I18N[lg.code][k] === 'string' && L.I18N[lg.code][k].length > 0, lg.code + '.' + k + ' 为空'));
  });
});
t('t()：按母语取文案，未知语言回落中文', () => {
  eq(L.t('title', 'zh-CN'), '消息翻译');
  eq(L.t('title', 'zh-TW'), '訊息翻譯');
  eq(L.t('title', 'en'), 'Message Translator');
  eq(L.t('title', 'ja'), 'メッセージ翻訳');
  eq(L.t('prov_llm', 'en'), 'Custom LLM');
  eq(L.t('title', 'xx-YY'), '消息翻译');
  eq(L.t('no_such_key', 'en'), 'no_such_key');
});

/* ---------------- 存储 / 官方形态 ---------------- */
t('官方形态：Ext.Service.install 收到合规包信息，存储走 settings 不碰 localStorage', () => {
  const local = fakeLocal();
  const { Ext, rec } = fakeExt();
  const S = loadStorage({ Ext, localStorage: local });
  eq(S.storageMode, 'service');
  eq(S.storageLabel(), '官方 settings');
  eq(rec.installs.length, 1);
  eq(rec.installs[0].name, S.PKG_NAME);
  ok(/^[A-Za-z0-9_]+\.[A-Za-z0-9_]+$/.test(S.PKG_NAME), S.PKG_NAME);
  const m = rec.installs[0].meta;
  ['name', 'author', 'privacy', 'versionName', 'versionCode', 'description', 'outerLoad', 'device', 'runAt'].forEach((k) => ok(k in m, '缺字段 ' + k));
  ok(typeof m.versionCode === 'number' && m.versionCode >= 1);
  eq(m.runAt, 'allReady'); eq(m.outerLoad, '');
  ok(m.privacy.length > 10);
  eq(S.storageWrite('k', 'v'), null);
  eq(rec.settings.k, 'v');
  eq(S.storageRead('k'), 'v');
  S.storageRemove('k');
  ok(rec.removes.indexOf('k') >= 0);
  eq(local.calls.get + local.calls.set + local.calls.remove, 0, '官方形态不许碰 localStorage');
});
t('注入形态：无 Ext.Service 时退回 localStorage', () => {
  const local = fakeLocal();
  const S = loadStorage({ localStorage: local });
  eq(S.storageMode, 'local');
  eq(S.storageWrite('k', 'v'), null);
  eq(local.data.k, 'v');
  eq(S.storageRead('k'), 'v');
  S.storageRemove('k');
  eq(local.data.k, undefined);
});
t('存储抛异常不崩：写失败返回 Error，读失败回 null', () => {
  const local = fakeLocal();
  const w = loadStorage({ Ext: fakeExt({ writeThrows: true }).Ext, localStorage: local });
  ok(w.storageWrite('k', 'v') instanceof Error);
  eq(w.storageRead('k'), null);
  const r = loadStorage({ Ext: fakeExt({ readThrows: true }).Ext, localStorage: local });
  eq(r.storageRead('k'), null);
});

/* ---------------- 发版件同步 ---------------- */
t('发布件与源码一致（publish.js 已跑过）', () => {
  const src = fs.readFileSync(SRC, 'utf8').replace(/\r\n/g, '\n');
  const ver = (src.match(/const VERSION = '([^']+)'/) || [])[1];
  ok(ver, '源码缺少 VERSION');
  ['release/iirose-translate.js', 'iirose-translate.js'].forEach((rel) => {
    const p = path.join(__dirname, '..', rel);
    ok(fs.existsSync(p), '缺少发布件 ' + rel + '（先跑 node tools/publish.js）');
    ok(fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n') === src, rel + ' 与 src 不一致');
  });
  const exp = fs.readFileSync(path.join(__dirname, 'expected-version.js'), 'utf8');
  ok(exp.indexOf(JSON.stringify(ver)) >= 0, 'tests/expected-version.js 版本落后');
});

console.log('\n== 结果 ==');
console.log('通过 ' + pass + ' / 失败 ' + fail);
if (failures.length) { console.log('失败明细:'); failures.forEach((f) => console.log('  - ' + f)); process.exit(1); }
console.log('全部通过');
