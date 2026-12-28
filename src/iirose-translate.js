/*! 消息翻译 v0.1.5 */
(function () {
  'use strict';

  const VERSION = '0.1.5';
  const VERSION_CODE = 6;          // 官方规范要求：数字版本号，每次发布递增 1
  try { window.__IIROSE_TRANSLATE_VERSION__ = VERSION; } catch (e) { }
  if (window.__IIROSE_TRANSLATE__) return;   // 幂等：重复注入只跑一次

  const STORE_KEY = 'iirose_translate_v1';
  const TAG = '[翻译]';

  /* ==========================================================================
   * STORAGE：官方插件形态（Ext.Service）与存储适配
   *   有官方运行时 → 走 instance.settings；没有 → 退回 localStorage。
   * ========================================================================== */
  // #region STORAGE
  const PKG_NAME = 'Northseacaviar.iiroseTranslate';
  const PKG_META = {
    name: '消息翻译',
    author: 'Northseacaviar',
    privacy: '在浏览器本地读取聊天消息文字，发送给所选的翻译服务（默认 MyMemory）以生成译文；不修改消息、不上报给插件作者。设置保存在插件自己的存储里。',
    versionName: VERSION,
    versionCode: VERSION_CODE,
    description: '自动识别不同语言的消息并翻译成你选的母语，译文显示在原消息下方。',
    outerLoad: '',
    icon: '', cover: '', poster: '',
    device: '*',
    runAt: 'allReady',
  };

  let service = null;
  try {
    if (typeof Ext !== 'undefined' && Ext && Ext.Service && typeof Ext.Service.install === 'function') {
      service = Ext.Service.install(PKG_NAME, PKG_META);
    }
  } catch (e) { service = null; }

  const storageMode = service ? 'service' : 'local';
  const storageLabel = () => (service ? '官方 settings' : '本地注入（localStorage）');

  function storageRead(key) {
    try {
      if (service) { const v = service.settings(key); return v === undefined ? null : v; }
      return localStorage.getItem(key);
    } catch (e) { storageWarn('读取存储', e); return null; }
  }
  function storageWrite(key, text) {
    try {
      if (service) service.settings(key, text); else localStorage.setItem(key, text);
      return null;
    } catch (e) { return e || new Error('unknown'); }
  }
  function storageRemove(key) {
    try {
      if (service) { if (typeof service.removeSettings === 'function') service.removeSettings(key); }
      else localStorage.removeItem(key);
      return null;
    } catch (e) { return e || new Error('unknown'); }
  }
  function storageText(v) {
    if (v === null || v === undefined) return null;
    if (typeof v === 'string') return v;
    try { return JSON.stringify(v); } catch (e) { return null; }
  }
  function storageWarn(where, e) {
    try { console.warn(TAG, where, (e && e.message) || e); } catch (_) { }
  }
  // #endregion STORAGE

  /* ==========================================================================
   * CORE：纯数据层（不碰 DOM / window，可被 tests/core.test.js 单独 extract 跑）
   * ========================================================================== */
  // #region CORE
  const CONF_VERSION = 1;

  const LANGS = [
    { code: 'zh-CN', name: '简体中文' },
    { code: 'zh-TW', name: '繁體中文' },
    { code: 'en', name: 'English' },
    { code: 'ja', name: '日本語' },
    { code: 'ko', name: '한국어' },
    { code: 'ru', name: 'Русский' },
    { code: 'fr', name: 'Français' },
    { code: 'de', name: 'Deutsch' },
    { code: 'es', name: 'Español' },
    { code: 'pt', name: 'Português' },
    { code: 'it', name: 'Italiano' },
    { code: 'vi', name: 'Tiếng Việt' },
    { code: 'th', name: 'ไทย' },
    { code: 'ar', name: 'العربية' },
  ];
  const PROVIDERS = [
    { id: 'mymemory', name: 'MyMemory（免费）' },
    { id: 'google', name: 'Google（免费）' },
    { id: 'llm', name: '自配 LLM' },
  ];
  const LATIN_LANGS = ['en', 'fr', 'de', 'es', 'pt', 'it', 'vi'];

  /* 面板界面文案：选哪个母语就用哪种语言显示（语言名 chip 始终用各语言自己的写法） */
  const I18N = {
    'zh-CN': {
      tag: '译', title: '消息翻译', enable: '启用翻译（自动翻非母语消息）', native: '我的母语（选一个）',
      source: '翻译源', prov_mymemory: 'MyMemory（免费）', prov_google: 'Google（免费）', prov_llm: '自配 LLM',
      ph_base: '接口地址，如 https://api.deepseek.com/v1', ph_key: 'API Key（只存在本机）', ph_model: '模型，如 deepseek-chat',
      save: '保存 LLM 配置', saved: 'LLM 配置已保存', saveFail: '保存失败（存储不可用）',
      on: '翻译中', off: '已关闭', nativeW: '母语', sourceW: '源', saveWarn: '⚠ 存盘失败',
      tr: '已翻', skip: '跳过', fail: '失败', cache: '缓存命中', queue: '队列', lastErr: '最近错',
      failLine: '翻译失败', retry: '点击重试',
    },
    'zh-TW': {
      tag: '譯', title: '訊息翻譯', enable: '啟用翻譯（自動翻非母語訊息）', native: '我的母語（選一個）',
      source: '翻譯來源', prov_mymemory: 'MyMemory（免費）', prov_google: 'Google（免費）', prov_llm: '自訂 LLM',
      ph_base: '介面網址，如 https://api.deepseek.com/v1', ph_key: 'API Key（只存本機）', ph_model: '模型，如 deepseek-chat',
      save: '儲存 LLM 設定', saved: 'LLM 設定已儲存', saveFail: '儲存失敗（儲存空間不可用）',
      on: '翻譯中', off: '已關閉', nativeW: '母語', sourceW: '來源', saveWarn: '⚠ 寫入失敗',
      tr: '已翻', skip: '略過', fail: '失敗', cache: '快取命中', queue: '佇列', lastErr: '最近錯誤',
      failLine: '翻譯失敗', retry: '點擊重試',
    },
    'en': {
      tag: 'Tr.', title: 'Message Translator', enable: 'Enable translation (auto-translate foreign messages)', native: 'My native language (pick one)',
      source: 'Translation source', prov_mymemory: 'MyMemory (free)', prov_google: 'Google (free)', prov_llm: 'Custom LLM',
      ph_base: 'Endpoint URL, e.g. https://api.deepseek.com/v1', ph_key: 'API Key (kept locally)', ph_model: 'Model, e.g. deepseek-chat',
      save: 'Save LLM settings', saved: 'LLM settings saved', saveFail: 'Save failed (storage unavailable)',
      on: 'Translating', off: 'Off', nativeW: 'Native', sourceW: 'Source', saveWarn: '⚠ save failed',
      tr: 'Translated', skip: 'Skipped', fail: 'Failed', cache: 'Cache hits', queue: 'Queue', lastErr: 'Last error',
      failLine: 'Translation failed', retry: 'click to retry',
    },
    'ja': {
      tag: '訳', title: 'メッセージ翻訳', enable: '翻訳を有効にする（母語以外を自動翻訳）', native: '母語（1つ選択）',
      source: '翻訳元', prov_mymemory: 'MyMemory（無料）', prov_google: 'Google（無料）', prov_llm: 'カスタム LLM',
      ph_base: 'エンドポイント URL（例: https://api.deepseek.com/v1）', ph_key: 'API Key（この端末のみ保存）', ph_model: 'モデル（例: deepseek-chat）',
      save: 'LLM 設定を保存', saved: 'LLM 設定を保存しました', saveFail: '保存に失敗しました（ストレージ利用不可）',
      on: '翻訳中', off: 'オフ', nativeW: '母語', sourceW: '翻訳元', saveWarn: '⚠ 保存失敗',
      tr: '翻訳済み', skip: 'スキップ', fail: '失敗', cache: 'キャッシュヒット', queue: 'キュー', lastErr: '最新のエラー',
      failLine: '翻訳に失敗しました', retry: 'クリックで再試行',
    },
    'ko': {
      tag: '번역', title: '메시지 번역', enable: '번역 사용 (모국어가 아닌 메시지 자동 번역)', native: '내 모국어 (하나 선택)',
      source: '번역 소스', prov_mymemory: 'MyMemory (무료)', prov_google: 'Google (무료)', prov_llm: '사용자 지정 LLM',
      ph_base: '엔드포인트 주소 (예: https://api.deepseek.com/v1)', ph_key: 'API Key (로컬에만 저장)', ph_model: '모델 (예: deepseek-chat)',
      save: 'LLM 설정 저장', saved: 'LLM 설정이 저장됨', saveFail: '저장 실패 (저장소 사용 불가)',
      on: '번역 중', off: '꺼짐', nativeW: '모국어', sourceW: '소스', saveWarn: '⚠ 저장 실패',
      tr: '번역됨', skip: '건너뜀', fail: '실패', cache: '캐시 적중', queue: '대기열', lastErr: '최근 오류',
      failLine: '번역 실패', retry: '클릭하여 재시도',
    },
    'ru': {
      tag: 'Пер.', title: 'Перевод сообщений', enable: 'Включить перевод (авто-перевод чужих сообщений)', native: 'Мой родной язык (выберите один)',
      source: 'Источник перевода', prov_mymemory: 'MyMemory (бесплатно)', prov_google: 'Google (бесплатно)', prov_llm: 'Свой LLM',
      ph_base: 'Адрес API, напр. https://api.deepseek.com/v1', ph_key: 'API Key (хранится локально)', ph_model: 'Модель, напр. deepseek-chat',
      save: 'Сохранить настройки LLM', saved: 'Настройки LLM сохранены', saveFail: 'Не удалось сохранить (хранилище недоступно)',
      on: 'Перевод активен', off: 'Выключено', nativeW: 'Родной', sourceW: 'Источник', saveWarn: '⚠ ошибка сохранения',
      tr: 'Переведено', skip: 'Пропущено', fail: 'Ошибки', cache: 'Из кэша', queue: 'Очередь', lastErr: 'Последняя ошибка',
      failLine: 'Ошибка перевода', retry: 'нажмите для повтора',
    },
    'fr': {
      tag: 'Trad.', title: 'Traducteur de messages', enable: 'Activer la traduction (messages étrangers)', native: 'Ma langue maternelle (choisir)',
      source: 'Source de traduction', prov_mymemory: 'MyMemory (gratuit)', prov_google: 'Google (gratuit)', prov_llm: 'LLM personnalisé',
      ph_base: 'URL de l API, ex. https://api.deepseek.com/v1', ph_key: 'Clé API (locale uniquement)', ph_model: 'Modèle, ex. deepseek-chat',
      save: 'Enregistrer config LLM', saved: 'Config LLM enregistrée', saveFail: 'Échec de l enregistrement (stockage indisponible)',
      on: 'Traduction active', off: 'Désactivé', nativeW: 'Langue', sourceW: 'Source', saveWarn: '⚠ échec écriture',
      tr: 'Traduits', skip: 'Ignorés', fail: 'Échecs', cache: 'Cache', queue: 'File', lastErr: 'Dernière erreur',
      failLine: 'Échec de traduction', retry: 'cliquer pour réessayer',
    },
    'de': {
      tag: 'Übers.', title: 'Nachrichten-Übersetzer', enable: 'Übersetzung aktivieren (Fremdsprachen automatisch)', native: 'Meine Muttersprache (wählen)',
      source: 'Übersetzungsquelle', prov_mymemory: 'MyMemory (kostenlos)', prov_google: 'Google (kostenlos)', prov_llm: 'Eigenes LLM',
      ph_base: 'Endpunkt-URL, z. B. https://api.deepseek.com/v1', ph_key: 'API-Key (nur lokal)', ph_model: 'Modell, z. B. deepseek-chat',
      save: 'LLM-Einstellungen speichern', saved: 'LLM-Einstellungen gespeichert', saveFail: 'Speichern fehlgeschlagen (Speicher nicht verfügbar)',
      on: 'Übersetzt', off: 'Aus', nativeW: 'Muttersprache', sourceW: 'Quelle', saveWarn: '⚠ Speichern fehlgeschlagen',
      tr: 'Übersetzt', skip: 'Übersprungen', fail: 'Fehler', cache: 'Cache-Treffer', queue: 'Warteschlange', lastErr: 'Letzter Fehler',
      failLine: 'Übersetzung fehlgeschlagen', retry: 'zum Wiederholen klicken',
    },
    'es': {
      tag: 'Trad.', title: 'Traductor de mensajes', enable: 'Activar traducción (mensajes en otros idiomas)', native: 'Mi idioma nativo (elige uno)',
      source: 'Fuente de traducción', prov_mymemory: 'MyMemory (gratis)', prov_google: 'Google (gratis)', prov_llm: 'LLM personalizado',
      ph_base: 'URL del endpoint, p. ej. https://api.deepseek.com/v1', ph_key: 'Clave API (solo local)', ph_model: 'Modelo, p. ej. deepseek-chat',
      save: 'Guardar configuración LLM', saved: 'Configuración LLM guardada', saveFail: 'Error al guardar (almacenamiento no disponible)',
      on: 'Traduciendo', off: 'Desactivado', nativeW: 'Idioma', sourceW: 'Fuente', saveWarn: '⚠ error al guardar',
      tr: 'Traducidos', skip: 'Omitidos', fail: 'Fallos', cache: 'Aciertos de caché', queue: 'Cola', lastErr: 'Último error',
      failLine: 'Error de traducción', retry: 'clic para reintentar',
    },
    'pt': {
      tag: 'Trad.', title: 'Tradutor de mensagens', enable: 'Ativar tradução (mensagens estrangeiras)', native: 'Meu idioma nativo (escolha um)',
      source: 'Fonte de tradução', prov_mymemory: 'MyMemory (grátis)', prov_google: 'Google (grátis)', prov_llm: 'LLM personalizado',
      ph_base: 'URL do endpoint, ex. https://api.deepseek.com/v1', ph_key: 'Chave API (só local)', ph_model: 'Modelo, ex. deepseek-chat',
      save: 'Salvar config LLM', saved: 'Config LLM salva', saveFail: 'Falha ao salvar (armazenamento indisponível)',
      on: 'Traduzindo', off: 'Desligado', nativeW: 'Idioma', sourceW: 'Fonte', saveWarn: '⚠ falha ao salvar',
      tr: 'Traduzidas', skip: 'Ignoradas', fail: 'Falhas', cache: 'Cache', queue: 'Fila', lastErr: 'Último erro',
      failLine: 'Falha na tradução', retry: 'clique para tentar de novo',
    },
    'it': {
      tag: 'Trad.', title: 'Traduttore di messaggi', enable: 'Attiva traduzione (messaggi stranieri)', native: 'La mia lingua madre (scegline una)',
      source: 'Fonte di traduzione', prov_mymemory: 'MyMemory (gratis)', prov_google: 'Google (gratis)', prov_llm: 'LLM personalizzato',
      ph_base: 'URL endpoint, es. https://api.deepseek.com/v1', ph_key: 'Chiave API (solo locale)', ph_model: 'Modello, es. deepseek-chat',
      save: 'Salva config LLM', saved: 'Config LLM salvata', saveFail: 'Salvataggio fallito (memoria indisponibile)',
      on: 'Traduzione attiva', off: 'Spento', nativeW: 'Lingua', sourceW: 'Fonte', saveWarn: '⚠ salvataggio fallito',
      tr: 'Tradotti', skip: 'Saltati', fail: 'Errori', cache: 'Cache', queue: 'Coda', lastErr: 'Ultimo errore',
      failLine: 'Traduzione fallita', retry: 'clicca per riprovare',
    },
    'vi': {
      tag: 'Dịch', title: 'Trình dịch tin nhắn', enable: 'Bật dịch (tự dịch tin nhắn ngoại ngữ)', native: 'Ngôn ngữ mẹ đẻ (chọn một)',
      source: 'Nguồn dịch', prov_mymemory: 'MyMemory (miễn phí)', prov_google: 'Google (miễn phí)', prov_llm: 'LLM tự cấu hình',
      ph_base: 'Địa chỉ API, vd https://api.deepseek.com/v1', ph_key: 'API Key (chỉ lưu cục bộ)', ph_model: 'Mô hình, vd deepseek-chat',
      save: 'Lưu cấu hình LLM', saved: 'Đã lưu cấu hình LLM', saveFail: 'Lưu thất bại (không lưu được)',
      on: 'Đang dịch', off: 'Đã tắt', nativeW: 'Ngôn ngữ', sourceW: 'Nguồn', saveWarn: '⚠ lỗi lưu',
      tr: 'Đã dịch', skip: 'Bỏ qua', fail: 'Lỗi', cache: 'Trúng cache', queue: 'Hàng đợi', lastErr: 'Lỗi gần nhất',
      failLine: 'Dịch thất bại', retry: 'nhấn để thử lại',
    },
    'th': {
      tag: 'แปล', title: 'ตัวแปลข้อความ', enable: 'เปิดการแปล (แปลข้อความภาษาอื่นอัตโนมัติ)', native: 'ภาษาหลักของฉัน (เลือกหนึ่งภาษา)',
      source: 'แหล่งแปล', prov_mymemory: 'MyMemory (ฟรี)', prov_google: 'Google (ฟรี)', prov_llm: 'LLM กำหนดเอง',
      ph_base: 'ที่อยู่ API เช่น https://api.deepseek.com/v1', ph_key: 'API Key (เก็บในเครื่องเท่านั้น)', ph_model: 'โมเดล เช่น deepseek-chat',
      save: 'บันทึกการตั้งค่า LLM', saved: 'บันทึกการตั้งค่า LLM แล้ว', saveFail: 'บันทึกไม่สำเร็จ (ที่เก็บข้อมูลใช้ไม่ได้)',
      on: 'กำลังแปล', off: 'ปิดอยู่', nativeW: 'ภาษา', sourceW: 'แหล่ง', saveWarn: '⚠ บันทึกไม่สำเร็จ',
      tr: 'แปลแล้ว', skip: 'ข้าม', fail: 'ผิดพลาด', cache: 'แคชตรง', queue: 'คิว', lastErr: 'ข้อผิดพลาดล่าสุด',
      failLine: 'แปลไม่สำเร็จ', retry: 'คลิกเพื่อลองใหม่',
    },
    'ar': {
      tag: 'ترجمة', title: 'مترجم الرسائل', enable: 'تفعيل الترجمة (ترجمة الرسائل الأجنبية تلقائيًا)', native: 'لغتي الأم (اختر واحدة)',
      source: 'مصدر الترجمة', prov_mymemory: 'MyMemory (مجاني)', prov_google: 'Google (مجاني)', prov_llm: 'LLM مخصص',
      ph_base: 'عنوان الـ API مثل https://api.deepseek.com/v1', ph_key: 'مفتاح API (يُحفظ محليًا فقط)', ph_model: 'النموذج مثل deepseek-chat',
      save: 'حفظ إعدادات LLM', saved: 'تم حفظ إعدادات LLM', saveFail: 'فشل الحفظ (التخزين غير متاح)',
      on: 'جارٍ الترجمة', off: 'متوقف', nativeW: 'اللغة', sourceW: 'المصدر', saveWarn: '⚠ فشل الحفظ',
      tr: 'مترجم', skip: 'متجاوز', fail: 'فشل', cache: 'إصابة الذاكرة', queue: 'الطابور', lastErr: 'آخر خطأ',
      failLine: 'فشل الترجمة', retry: 'انقر لإعادة المحاولة',
    },
  };
  function t(key, lang) {
    const m = I18N[lang] || I18N['zh-CN'];
    if (m && m[key] !== undefined) return m[key];
    const e = I18N['en'];
    if (e && e[key] !== undefined) return e[key];
    return key;
  }

  function defaultConf() {
    return {
      confVersion: CONF_VERSION,
      enabled: true,
      target: 'zh-CN',
      provider: 'mymemory',
      llmBase: '',
      llmKey: '',
      llmModel: '',
      fab: null,        // { left, top } 用户拖到的位置
      panel: null,
    };
  }

  function isValidLang(code) {
    for (let i = 0; i < LANGS.length; i++) if (LANGS[i].code === code) return true;
    return false;
  }
  function isProvider(id) {
    for (let i = 0; i < PROVIDERS.length; i++) if (PROVIDERS[i].id === id) return true;
    return false;
  }
  function langName(code) {
    for (let i = 0; i < LANGS.length; i++) if (LANGS[i].code === code) return LANGS[i].name;
    return String(code || '');
  }
  function providerName(id) {
    for (let i = 0; i < PROVIDERS.length; i++) if (PROVIDERS[i].id === id) return PROVIDERS[i].name;
    return String(id || '');
  }
  function posOf(v) {
    if (!v || typeof v !== 'object') return null;
    const l = Number(v.left), t = Number(v.top);
    if (!isFinite(l) || !isFinite(t)) return null;
    return { left: Math.round(l), top: Math.round(t) };
  }

  function normalizeConf(raw) {
    const c = defaultConf();
    if (!raw || typeof raw !== 'object') return c;
    if (typeof raw.enabled === 'boolean') c.enabled = raw.enabled;
    if (isValidLang(raw.target)) c.target = raw.target;
    if (isProvider(raw.provider)) c.provider = raw.provider;
    if (typeof raw.llmBase === 'string') c.llmBase = raw.llmBase.slice(0, 500);
    if (typeof raw.llmKey === 'string') c.llmKey = raw.llmKey.slice(0, 500);
    if (typeof raw.llmModel === 'string') c.llmModel = raw.llmModel.slice(0, 100);
    c.fab = posOf(raw.fab);
    c.panel = posOf(raw.panel);
    return c;
  }

  /* ---- 文本清理 ---- */
  function cleanChatText(raw) {
    let s = String(raw == null ? '' : raw);
    s = s.replace(/[\u200b-\u200f\u202a-\u202e\ufeff]/g, '');
    s = s.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();
    return s;
  }
  function cleanText(raw) {
    let s = cleanChatText(raw);
    s = s.replace(/https?:\/\/\S+/gi, ' ');
    s = s.replace(/[ \t\n]+/g, ' ').trim();
    return s;
  }

  /* ---- 语种识别：按文字系统 + 拉丁语常用词打分（纯启发式，不联网） ---- */
  function mkSet(arr) { const o = {}; for (let i = 0; i < arr.length; i++) o[arr[i]] = 1; return o; }
  const STOP = {
    en: mkSet('the and you is are to of in it that this what for on with have not be was i my me do does can will how why where hello hi thanks thank yes no please good morning night im dont its youre'.split(' ')),
    fr: mkSet('le la les de des du un une et est je tu il elle nous vous ils pas que qui dans pour avec sur bonjour merci oui non suis est ce cest quoi comment pourquoi bien tres beaucoup'.split(' ')),
    de: mkSet('der die das und ist ich du er sie es wir ihr nicht mit von zu den dem ein eine auf fur wie was hallo danke ja nein bin habe guten morgen'.split(' ')),
    es: mkSet('el la los las de que y en un una es por con para no se del al como pero mas hola gracias si estoy tengo eres buenos dias buenas'.split(' ')),
    pt: mkSet('o a os as de que e em um uma para com nao se do da como mas mais ola obrigado obrigada sim estou tenho voce bom dia'.split(' ')),
    it: mkSet('il lo la gli le di che e in un una per con non si del al come ma piu ciao grazie sono ho sei buongiorno buonasera'.split(' ')),
    vi: mkSet('va la cua co khong toi ban anh em chung mot nhung duoc nay do cho voi xin chao cam on vang dung sao nhieu lam'.split(' ')),
  };

  function cnt(text, re) { const m = text.match(re); return m ? m.length : 0; }
  const RE_LATIN_WORD = /\p{Script=Latin}+(?:['’]\p{Script=Latin}+)*/gu;

  function latinDetect(text) {
    const words = String(text || '').toLowerCase().match(RE_LATIN_WORD) || [];
    if (!words.length) return '';
    for (let i = 0; i < words.length; i++) words[i] = words[i].replace(/['’]/g, '');
    let best = '', bs = 0;
    for (let i = 0; i < LATIN_LANGS.length; i++) {
      const lg = LATIN_LANGS[i], set = STOP[lg];
      let s = 0;
      for (let j = 0; j < words.length; j++) if (set[words[j]]) s++;
      if (s > bs) { bs = s; best = lg; }
    }
    if (bs >= 1) return best;
    // 特殊字符/声调符号兜底
    if (/[ăâđêôơưịụọạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/.test(text)) return 'vi';
    if (/[ñ¿¡]/.test(text)) return 'es';
    if (/[ãõ]/.test(text)) return 'pt';
    return '';
  }

  function detectLang(raw) {
    const t = String(raw || '').normalize('NFC').replace(/\p{Number}/gu, ' ');
    const han = cnt(t, /\p{Script=Han}/gu);
    const kana = cnt(t, /[\p{Script=Hiragana}\p{Script=Katakana}]/gu);
    // 中日韩等按字，拉丁/西里尔/希腊文按词。平票时保留排在前面的候选。
    const cands = [
      { lang: kana > 0 ? 'ja' : 'zh', n: han + kana },
      { lang: 'ko', n: cnt(t, /\p{Script=Hangul}/gu) },
      { lang: 'ru', n: cnt(t, /\p{Script=Cyrillic}+/gu) },
      { lang: 'el', n: cnt(t, /\p{Script=Greek}+/gu) },
      { lang: 'ar', n: cnt(t, /\p{Script=Arabic}/gu) },
      { lang: 'th', n: cnt(t, /\p{Script=Thai}/gu) },
      { lang: 'hi', n: cnt(t, /\p{Script=Devanagari}/gu) },
      { lang: 'latin', n: cnt(t, RE_LATIN_WORD) },
    ];
    let best = null;
    for (let i = 0; i < cands.length; i++) {
      if (cands[i].n > 0 && (!best || cands[i].n > best.n)) best = cands[i];
    }
    if (!best) return null;
    if (best.lang !== 'latin') return best.lang;
    return latinDetect(t) || 'latin';
  }

  function baseLang(code) { return String(code || '').toLowerCase().split('-')[0]; }

  function shouldTranslate(raw, target) {
    const t = cleanText(raw);
    if (!t || t.length < 2) return false;
    const lang = detectLang(t);
    if (!lang) return false;
    const tb = baseLang(target);
    if (lang === 'latin') return LATIN_LANGS.indexOf(tb) < 0;   // 拉丁文认不准语种时：母语是拉丁语系就不翻
    if (lang === 'zh') return tb !== 'zh';
    return lang !== tb;
  }

  /* ---- 长文分块 ---- */
  function chunkText(raw, max) {
    const text = String(raw || '');
    const lim = max || 450;
    if (text.length <= lim) return [text];
    const segs = text.match(/[^。！？.!?\n]+[。！？.!?\n]*/g) || [text];
    const out = [];
    let cur = '';
    for (let i = 0; i < segs.length; i++) {
      let s = segs[i];
      if ((cur + s).length > lim && cur) { out.push(cur); cur = ''; }
      while (s.length > lim) {
        out.push(s.slice(0, lim));
        s = s.slice(lim);
      }
      cur += s;
    }
    if (cur) out.push(cur);
    return out.length ? out : [text];
  }

  /* ---- 翻译源：MyMemory ---- */
  function mymemoryUrl(text, target) {
    return 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(text) +
      '&langpair=' + encodeURIComponent('autodetect|' + target);
  }
  function parseMyMemory(res, target) {
    let j = res;
    if (typeof j === 'string') { try { j = JSON.parse(j); } catch (e) { return { ok: false, error: '返回不是 JSON' }; } }
    if (!j || typeof j !== 'object') return { ok: false, error: '返回为空' };
    const rd = j.responseData || {};
    const dt = String(rd.translatedText || '');
    const status = Number(j.responseStatus || 0);
    if (j.quotaFinished || /MYMEMORY WARNING/i.test(dt)) return { ok: false, error: '免费额度已用完' };
    if (status !== 200 || !dt) return { ok: false, error: String(rd.responseDetails || ('HTTP ' + status)) };
    const det = rd.detectedLanguage || '';
    if (det && baseLang(det) === baseLang(target)) return { ok: true, same: true, text: '', detected: det };
    return { ok: true, text: dt, detected: det };
  }

  /* ---- 翻译源：Google gtx ---- */
  function googleUrl(text, target) {
    return 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&dt=t&tl=' +
      encodeURIComponent(target) + '&q=' + encodeURIComponent(text);
  }
  function parseGoogle(res, target) {
    let j = res;
    if (typeof j === 'string') { try { j = JSON.parse(j); } catch (e) { return { ok: false, error: '返回不是 JSON' }; } }
    if (!Array.isArray(j) || !Array.isArray(j[0])) return { ok: false, error: '返回形状不认识' };
    let out = '';
    for (let i = 0; i < j[0].length; i++) {
      const seg = j[0][i];
      if (seg && typeof seg[0] === 'string') out += seg[0];
    }
    out = out.trim();
    const det = typeof j[2] === 'string' ? j[2] : '';
    if (!out) return { ok: false, error: '返回为空' };
    if (det && baseLang(det) === baseLang(target)) return { ok: true, same: true, text: '', detected: det };
    return { ok: true, text: out, detected: det };
  }

  /* ---- 翻译源：OpenAI 兼容 LLM ---- */
  function llmEndpoint(base) {
    let b = String(base || '').trim().replace(/\/+$/, '');
    if (!b) return '';
    if (/\/chat\/completions$/i.test(b)) return b;
    if (/\/v\d+(beta)?$/i.test(b)) return b + '/chat/completions';
    return b + '/v1/chat/completions';
  }
  function llmBody(text, target, model) {
    return JSON.stringify({
      model: model || 'deepseek-chat',
      temperature: 0,
      stream: false,
      messages: [
        { role: 'system', content: 'You are a translation engine. Translate the user message into ' + langName(target) + ' (' + target + '). Output only the translation, no quotes, no notes. If the message is already in the target language, output exactly __SAME__.' },
        { role: 'user', content: text },
      ],
    });
  }
  function parseLlm(res) {
    let j = res;
    if (typeof j === 'string') { try { j = JSON.parse(j); } catch (e) { return { ok: false, error: '返回不是 JSON' }; } }
    if (!j || typeof j !== 'object') return { ok: false, error: '返回为空' };
    if (j.error) return { ok: false, error: String(j.error.message || j.error) };
    const ch = j.choices && j.choices[0];
    const c = ch && ch.message && ch.message.content;
    if (typeof c !== 'string' || !c.trim()) return { ok: false, error: 'LLM 没有返回译文' };
    const t = c.trim().replace(/^["'“”]+|["'“”]+$/g, '').trim();
    if (t === '__SAME__') return { ok: true, same: true, text: '' };
    return { ok: true, text: t };
  }

  function cacheKey(conf, text) {
    return String(conf.provider || '') + '|' + String(conf.target || '') + '|' + String(text || '');
  }
  // #endregion

  /* ==========================================================================
   * 运行时：DOM / 网络 / 队列 / UI
   * ========================================================================== */
  const Z = 2147483000;
  const FAB_SIZE = (typeof window !== 'undefined' && window.innerWidth < 520) ? 52 : 46;
  const LINE_CLASS = 'iirose-tr-line';
  const MAX_CONC = 2;
  const REQ_GAP = 250;
  const MAX_SCAN = 50;
  const MAX_CACHE = 400;
  const NET_TIMEOUT = 12000;

  let store = { v: 1, conf: defaultConf() };
  let ui = { fab: null, panel: null, status: null, stats: null, chips: null, prov: null, llmBox: null, enabledRow: null, closeBtn: null };
  let obs = null;
  let saveFailed = false;
  let lastError = '';
  const cache = new Map();
  const Q = [];
  let inflight = 0;
  const stats = { translated: 0, skipped: 0, failed: 0, requests: 0, cacheHits: 0 };

  function log() { try { if (console && console.log) console.log.apply(console, [TAG].concat(Array.prototype.slice.call(arguments))); } catch (e) { } }
  function noteError(where, e) { try { lastError = where + ': ' + ((e && e.message) || e); console.warn(TAG, where, (e && e.message) || e); } catch (_) { } }

  /* ---- 存储读写 ---- */
  function loadStore() {
    try {
      const raw = storageText(storageRead(STORE_KEY));
      if (!raw) return;
      const o = JSON.parse(raw);
      store = { v: 1, conf: normalizeConf(o && o.conf) };
    } catch (e) { noteError('读配置', e); }
  }
  function saveStore() {
    const err = storageWrite(STORE_KEY, JSON.stringify({ v: 1, conf: store.conf }));
    saveFailed = !!err;
    if (err) noteError('写配置', err);
  }

  /* ---- DOM helpers ---- */
  function el(tag, style, text) {
    const n = document.createElement(tag);
    if (style) for (const k in style) n.style[k] = style[k];
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function imp(tag, style, text) {
    const n = document.createElement(tag);
    if (style) for (const k in style) n.style.setProperty(k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase()), style[k], 'important');
    if (text !== undefined) n.textContent = text;
    return n;
  }

  const POINTER_MOUSE_GAP = 80;
  function onPress(node, fn) {
    let pressed = false, firedByGesture = false, lastPointerAt = 0;
    const down = () => { pressed = true; firedByGesture = false; };
    const up = () => { if (pressed) { fn(); firedByGesture = true; } pressed = false; };
    const compat = () => (Date.now() - lastPointerAt) < POINTER_MOUSE_GAP;
    node.addEventListener('pointerdown', () => { lastPointerAt = Date.now(); down(); });
    node.addEventListener('pointerup', () => { lastPointerAt = Date.now(); up(); });
    node.addEventListener('mousedown', () => { if (compat()) return; down(); });
    node.addEventListener('mouseup', () => { if (compat()) return; up(); });
    node.addEventListener('click', () => {
      if (compat()) return;
      if (firedByGesture) { firedByGesture = false; return; }
      fn();
    });
    document.addEventListener('mouseup', () => { pressed = false; });
    return node;
  }

  function clampToViewport(left, top, w, h) {
    const vw = window.innerWidth || 0, vh = window.innerHeight || 0;
    const maxL = Math.max(4, vw - (w || FAB_SIZE) - 4), maxT = Math.max(4, vh - (h || FAB_SIZE) - 4);
    return { left: Math.round(Math.min(Math.max(4, left), maxL)), top: Math.round(Math.min(Math.max(4, top), maxT)) };
  }
  function defaultFabPos() {
    const vw = window.innerWidth || 0, vh = window.innerHeight || 0;
    let left = vw - 60, top = vh - 260;
    if (vw < 520) { left = vw - FAB_SIZE - 8; top = Math.round(vh / 2 - FAB_SIZE / 2); }
    if (top < 8) top = vh - FAB_SIZE - 60;
    return clampToViewport(left, top, FAB_SIZE, FAB_SIZE);
  }

  function makeDraggable(node, handle, onClick, onDrop) {
    let sx = 0, sy = 0, ox = 0, oy = 0, moved = 0, dragging = false;
    let gid = 0, ended = -1, usingPointer = false;
    let ew = 0, eh = 0, vdx = 0, vdy = 0;
    const DRAG_MIN = 5;
    try { handle.style.touchAction = 'none'; } catch (_) { }
    const start = (e) => {
      if (e.pointerType === 'mouse' && e.button) return;
      if (e.target && e.target.closest && e.target.closest('[data-tr-nodrag]')) return;
      gid++; dragging = true; moved = 0;
      sx = e.clientX; sy = e.clientY;
      ox = node.offsetLeft; oy = node.offsetTop;
      const r0 = node.getBoundingClientRect();
      ew = r0.width || node.offsetWidth || 0; eh = r0.height || node.offsetHeight || 0;
      vdx = r0.left - ox; vdy = r0.top - oy;
      try { if (e.pointerId !== undefined && handle.setPointerCapture) handle.setPointerCapture(e.pointerId); } catch (_) { }
      if (e.cancelable) e.preventDefault();
    };
    const move = (e) => {
      if (!dragging) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      moved = Math.max(moved, Math.abs(dx) + Math.abs(dy));
      if (moved >= DRAG_MIN) {
        const r = node.getBoundingClientRect();
        const p = clampToViewport(ox + dx + vdx, oy + dy + vdy, r.width || ew, r.height || eh);
        node.style.left = Math.round(p.left - vdx) + 'px';
        node.style.top = Math.round(p.top - vdy) + 'px';
      }
    };
    const end = () => {
      if (!dragging || ended === gid) return;
      ended = gid; dragging = false;
      if (moved < DRAG_MIN) { if (onClick) onClick(); return; }
      const r = node.getBoundingClientRect();
      const p = clampToViewport(r.left, r.top, r.width || ew, r.height || eh);
      const nl = Math.round(p.left - vdx), nt = Math.round(p.top - vdy);
      if (nl !== node.offsetLeft || nt !== node.offsetTop) { node.style.left = nl + 'px'; node.style.top = nt + 'px'; }
      if (onDrop) onDrop(node.offsetLeft, node.offsetTop);
    };
    handle.addEventListener('pointerdown', (e) => { usingPointer = true; start(e); });
    handle.addEventListener('pointerup', () => { usingPointer = false; end(); });
    handle.addEventListener('pointercancel', () => { dragging = false; ended = gid; });
    handle.addEventListener('pointermove', move);
    handle.addEventListener('mousedown', (e) => { if (usingPointer) return; start(e); });
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', () => { end(); });
  }

  /* ---- 消息单元与文本（单元 = 正文容器 .chatContentHolder / .msgtext，一行多消息各算一个） ---- */
  function isInMsgBox(n) { return !!(n && n.closest && n.closest('.msgholderBox, #msgholder')); }
  function isCardUnit(h) {
    const m = h && h.closest ? h.closest('.msg') : null;
    return !!(m && m.querySelector && m.querySelector('[class*="systemCardMediaShare"]'));
  }
  function isTopHolder(h) {
    const top = h && h.closest ? h.closest('.chatContentHolder, .msgtext') : null;
    return !top || top === h;
  }
  function getRows() {
    const out = [];
    let nodes;
    try { nodes = document.querySelectorAll('.msgholderBox .msg .chatContentHolder, .msgholderBox .msg .msgtext, #msgholder .msg .chatContentHolder, #msgholder .msg .msgtext'); } catch (e) { return out; }
    for (let i = 0; i < nodes.length; i++) {
      const h = nodes[i];
      if (out.indexOf(h) >= 0) continue;
      if (!isTopHolder(h) || !isInMsgBox(h) || isCardUnit(h)) continue;
      out.push(h);
    }
    return out;
  }
  function textOfRow(h) {
    if (!h) return '';
    if (!h.querySelector('br, div, p')) return cleanChatText(h.textContent);
    // textContent 会吞掉 br，innerText 又会按页面样式折叠文本节点内的换行。
    let text = '';
    function read(node) {
      if (node.nodeType === 3) { text += node.nodeValue; return; }
      if (node.nodeType !== 1) return;
      if (node.tagName === 'BR') { text += '\n'; return; }
      const block = node.tagName === 'DIV' || node.tagName === 'P';
      if (block && text && !text.endsWith('\n')) text += '\n';
      for (let child = node.firstChild; child; child = child.nextSibling) read(child);
      if (block && !text.endsWith('\n')) text += '\n';
    }
    read(h);
    return cleanChatText(text);
  }
  function removeRowLines(h) {
    if (!h) return;
    if (h.__trLine && h.__trLine.parentNode) h.__trLine.parentNode.removeChild(h.__trLine);
    h.__trLine = null;
  }
  function rowHasLine(h) { return !!(h && h.__trLine && h.__trLine.parentNode); }

  function buildLine(kind, text, onRetry) {
    const col = kind === 'err' ? '#e0a080' : '#a3aebb';
    const line = imp('div', {
      display: 'block', boxSizing: 'border-box', width: 'auto', maxWidth: '100%',
      margin: '4px 0 0 0', padding: '0 2px', background: 'transparent', border: 'none',
      fontSize: '12px', lineHeight: '1.5', fontWeight: '400',
      color: col, fontStyle: 'normal', textAlign: 'left',
      wordBreak: 'break-word', whiteSpace: 'pre-wrap',
      cursor: kind === 'err' ? 'pointer' : 'auto', userSelect: 'text',
    });
    line.className = LINE_CLASS;
    line.setAttribute('data-iirose-tr', kind || 'ok');
    const tag = imp('span', {
      color: '#7f98b0', fontSize: '11px', fontWeight: '400', fontStyle: 'normal', marginRight: '4px',
    }, t('tag', store.conf.target) + (kind === 'err' ? '× ' : ' '));
    line.appendChild(tag);
    line.appendChild(imp('span', {
      color: col, fontSize: '12px', fontWeight: '400', fontStyle: 'normal', lineHeight: '1.5',
      whiteSpace: 'pre-wrap',
    }, text));
    if (kind === 'err' && onRetry) onPress(line, onRetry);
    return line;
  }
  function placeLine(unit, line) {
    // 放在正文容器后面（消息框内部、原文正下方）
    if (unit && unit.parentNode) unit.parentNode.insertBefore(line, unit.nextSibling);
    else return false;
    unit.__trLine = line;
    return true;
  }
  function renderLine(unit, text, kind, onRetry) {
    if (!unit || !document.documentElement.contains(unit)) return;
    removeRowLines(unit);
    placeLine(unit, buildLine(kind, text, onRetry));
  }
  function clearAllLines() {
    let lines;
    try { lines = document.querySelectorAll('.' + LINE_CLASS); } catch (e) { lines = []; }
    for (let i = 0; i < lines.length; i++) if (lines[i].parentNode) lines[i].parentNode.removeChild(lines[i]);
    const rows = getRows();
    for (let i = 0; i < rows.length; i++) {
      rows[i].__trKey = ''; rows[i].__trQueuedKey = ''; rows[i].__trRetry = 0; rows[i].__trLine = null;
    }
    Q.length = 0;
  }

  /* ---- 网络 ---- */
  function fetchJson(url, opts) {
    return new Promise((resolve) => {
      let done = false;
      const ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      const timer = setTimeout(() => { if (!done) { done = true; try { if (ctl) ctl.abort(); } catch (_) { } resolve({ ok: false, error: '超时' }); } }, NET_TIMEOUT);
      const finish = (r) => { if (done) return; done = true; clearTimeout(timer); resolve(r); };
      try {
        const init = Object.assign({ cache: 'no-store', credentials: 'omit' }, opts || {});
        if (ctl) init.signal = ctl.signal;
        fetch(url, init).then((resp) => {
          return resp.text().then((txt) => {
            if (!resp.ok) return finish({ ok: false, error: 'HTTP ' + resp.status });
            let j;
            try { j = JSON.parse(txt); } catch (e) { return finish({ ok: false, error: '返回不是 JSON' }); }
            finish({ ok: true, json: j });
          });
        }).catch((e) => finish({ ok: false, error: (e && e.name === 'AbortError') ? '超时' : '网络错误' }));
      } catch (e) { finish({ ok: false, error: '网络错误' }); }
    });
  }

  async function requestOne(text, target, cfg) {
    if (cfg.provider === 'google') {
      const r = await fetchJson(googleUrl(text, target));
      if (!r.ok) return r;
      return parseGoogle(r.json, target);
    }
    if (cfg.provider === 'llm') {
      const ep = llmEndpoint(cfg.llmBase);
      if (!ep || !cfg.llmModel) return { ok: false, error: '请先在面板填写 LLM 接口地址与模型' };
      const headers = { 'Content-Type': 'application/json' };
      if (cfg.llmKey) headers['Authorization'] = 'Bearer ' + cfg.llmKey;
      const r = await fetchJson(ep, { method: 'POST', headers: headers, body: llmBody(text, target, cfg.llmModel) });
      if (!r.ok) return r;
      return parseLlm(r.json);
    }
    const r = await fetchJson(mymemoryUrl(text, target));
    if (!r.ok) return r;
    return parseMyMemory(r.json, target);
  }

  async function doTranslate(text, target, cfg, isCurrent) {
    // 整条消息已判定语种。逐行请求，避免翻译源合并行；空行和同语片段原位保留。
    const lines = text.split(/\r\n?|\n/);
    let translated = false;
    let requested = false;
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].trim() || (lines.length > 1 && !/\p{Letter}/u.test(cleanText(lines[i])))) continue;
      const parts = chunkText(lines[i], 450);
      for (let j = 0; j < parts.length; j++) {
        if (requested) await new Promise(resolve => setTimeout(resolve, REQ_GAP));
        if (isCurrent && !isCurrent()) return { ok: false, error: '任务已取消' };
        requested = true;
        stats.requests++;
        const r = await requestOne(parts[j], target, cfg);
        if (!r.ok) return r;
        if (r.same) continue;
        if (!r.text || !r.text.trim()) return { ok: false, error: '译文为空' };
        parts[j] = r.text.trim();
        translated = true;
      }
      lines[i] = parts.join(' ');
    }
    if (!translated) return { ok: true, same: true, text: '' };
    return { ok: true, text: lines.join('\n').trim() };
  }

  function cacheSet(k, v) {
    if (cache.has(k)) cache.delete(k);
    cache.set(k, v);
    while (cache.size > MAX_CACHE) {
      const first = cache.keys().next();
      if (first.done) break;
      cache.delete(first.value);
    }
  }

  /* ---- 队列 / 调度 ---- */
  function scheduleRow(row) {
    if (!row || row.nodeType !== 1 || !store.conf.enabled) return;
    if (!isInMsgBox(row)) return;
    if (row.classList && row.classList.contains(LINE_CLASS)) return;
    const text = textOfRow(row);
    if (!text) {
      const n = row.__trRetry = (row.__trRetry || 0) + 1;
      if (n <= 2) setTimeout(() => scheduleRow(row), 500);   // 内容可能晚一步才填好
      return;
    }
    row.__trRetry = 0;
    const conf = store.conf;
    const key = conf.provider + '|' + conf.target + '|' + text;
    if (row.__trKey === key) return;
    if (row.__trKey && row.__trKey !== key) removeRowLines(row);
    if (!shouldTranslate(text, conf.target)) {
      row.__trKey = key;
      stats.skipped++;
      refreshStatus();
      return;
    }
    row.__trKey = key;
    const ck = cacheKey(conf, text);
    if (cache.has(ck)) {
      stats.cacheHits++;
      const hit = cache.get(ck);
      if (!hit.same && hit.text) renderLine(row, hit.text, 'ok', null);
      return;
    }
    if (row.__trQueuedKey === key) return;
    row.__trQueuedKey = key;
    Q.push({
      row: row, text: text, key: key, ck: ck, target: conf.target, provider: conf.provider,
      cfg: { provider: conf.provider, target: conf.target, llmBase: conf.llmBase, llmKey: conf.llmKey, llmModel: conf.llmModel },
    });
    pump();
  }

  function pump() {
    if (!store.conf.enabled || !Q.length || inflight >= MAX_CONC) return;
    const job = Q.shift();
    inflight++;
    const fin = () => { inflight--; pump(); refreshStatus(); };
    setTimeout(() => { runJob(job).then(fin, fin); }, REQ_GAP);
    if (Q.length) setTimeout(pump, REQ_GAP);
  }

  async function runJob(job) {
    const isCurrent = () => store.conf.enabled && job.row.__trKey === job.key &&
      store.conf.provider === job.provider && store.conf.target === job.target &&
      document.documentElement.contains(job.row);
    let res;
    try { res = await doTranslate(job.text, job.target, job.cfg, isCurrent); }
    catch (e) { res = { ok: false, error: (e && e.message) || '异常' }; }
    if (job.row.__trQueuedKey === job.key) job.row.__trQueuedKey = '';
    if (!isCurrent()) return;
    const cur = store.conf;
    if (res.ok && res.same) { stats.skipped++; return; }
    if (res.ok && res.text) {
      cacheSet(job.ck, { text: res.text });
      renderLine(job.row, res.text, 'ok', null);
      stats.translated++;
      return;
    }
    stats.failed++;
    lastError = res.error || '未知错误';
    const row = job.row;
    renderLine(row, t('failLine', cur.target) + ' (' + lastError + ') · ' + t('retry', cur.target), 'err', () => {
      row.__trKey = ''; row.__trQueuedKey = ''; removeRowLines(row); scheduleRow(row);
    });
  }

  function rescanAll() {
    if (!store.conf.enabled) return;
    const rows = getRows();
    const start = Math.max(0, rows.length - MAX_SCAN);
    // 从新到旧：切换母语/翻译源后先翻最新的消息
    for (let i = rows.length - 1; i >= start; i--) scheduleRow(rows[i]);
    refreshStatus();
  }

  function rowsInNode(n) {
    const out = [];
    if (!n || n.nodeType !== 1) return out;
    if (n.classList && n.classList.contains(LINE_CLASS)) return out;
    function addIfUnit(h) {
      if (!h || !h.closest || !h.closest('.msg')) return;
      if (!isTopHolder(h) || !isInMsgBox(h) || isCardUnit(h)) return;
      if (out.indexOf(h) < 0) out.push(h);
    }
    if (n.matches && (n.matches('.chatContentHolder') || n.matches('.msgtext'))) addIfUnit(n);
    if (n.querySelectorAll) {
      const hs = n.querySelectorAll('.chatContentHolder, .msgtext');
      for (let i = 0; i < hs.length; i++) addIfUnit(hs[i]);
    }
    return out;
  }

  function startObserver() {
    try {
      obs = new MutationObserver((muts) => {
        for (let i = 0; i < muts.length; i++) {
          const added = muts[i].addedNodes;
          for (let j = 0; j < added.length; j++) {
            const rows = rowsInNode(added[j]);
            for (let k = 0; k < rows.length; k++) scheduleRow(rows[k]);
          }
        }
      });
      obs.observe(document.documentElement, { childList: true, subtree: true });
    } catch (e) { noteError('观察者', e); }
  }

  /* ---- 配置修改入口（API 与面板共用） ---- */
  function setEnabled(on) {
    store.conf.enabled = !!on;
    saveStore();
    if (!store.conf.enabled) {
      clearAllLines();
      log('已关闭翻译');
    } else {
      rescanAll();
      log('已开启翻译 → ' + store.conf.target);
    }
    if (ui.setEnabledRow) ui.setEnabledRow(store.conf.enabled);
    refreshStatus();
  }
  function setTarget(code) {
    if (!isValidLang(code) || store.conf.target === code) return;
    store.conf.target = code;
    saveStore();
    clearAllLines();
    applyLang();
    rescanAll();
    log('母语 →', code);
  }
  function setProvider(id) {
    if (!isProvider(id) || store.conf.provider === id) return;
    store.conf.provider = id;
    saveStore();
    clearAllLines();
    rescanAll();
    paintProviders();
    refreshStatus();
    log('翻译源 →', id);
  }
  function setLlm(o) {
    o = o || {};
    if (typeof o.base === 'string') store.conf.llmBase = o.base.trim();
    if (typeof o.key === 'string') store.conf.llmKey = o.key.trim();
    if (typeof o.model === 'string') store.conf.llmModel = o.model.trim();
    saveStore();
  }

  /* ---- UI ---- */
  function toggleRow(key, label, on, onChange, compact) {
    const row = imp('div', {
      display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 12px',
      cursor: 'pointer', userSelect: 'none', background: 'transparent',
      borderBottom: compact ? 'none' : '1px solid #2a2b33',
    });
    row.setAttribute('data-tr-key', key);
    const box = imp('span', {
      width: '14px', height: '14px', borderRadius: '3px', border: '1px solid #6b7280',
      display: 'inline-block', flexShrink: '0', background: on ? '#2b6cb0' : '#2a2b33',
      boxShadow: on ? 'inset 0 0 0 3px #1e1f26' : 'none',
    });
    const text = imp('span', { fontSize: '12px', color: on ? '#e6e9ee' : '#9aa3ad', flex: '1' }, label);
    row.appendChild(box); row.appendChild(text);
    let state = !!on;
    function paint() {
      box.style.setProperty('background', state ? '#2b6cb0' : '#2a2b33', 'important');
      box.style.setProperty('box-shadow', state ? 'inset 0 0 0 3px #1e1f26' : 'none', 'important');
      text.style.setProperty('color', state ? '#e6e9ee' : '#9aa3ad', 'important');
    }
    function fire() { state = !state; paint(); onChange(state); }
    onPress(row, fire);
    row.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); fire(); } });
    row.__setState = (v) => { state = !!v; paint(); };
    row.__setLabel = (txt) => { text.textContent = txt; };
    paint();
    return row;
  }

  function chip(txt, active, fn) {
    const b = el('button', {
      background: active ? '#2b6cb0' : '#2a2b33', color: active ? '#fff' : '#c9c9d0',
      border: '1px solid ' + (active ? '#2b6cb0' : '#3a3b44'), borderRadius: '5px',
      padding: '5px 8px', cursor: 'pointer', fontSize: '11px', whiteSpace: 'nowrap',
    }, txt);
    onPress(b, fn);
    return b;
  }

  function buildUi() {
    const fabPos = store.conf.fab ? clampToViewport(store.conf.fab.left, store.conf.fab.top, FAB_SIZE, FAB_SIZE) : defaultFabPos();
    const fab = imp('div', {
      position: 'fixed', left: fabPos.left + 'px', top: fabPos.top + 'px',
      width: FAB_SIZE + 'px', height: FAB_SIZE + 'px', borderRadius: '50%',
      background: '#2b6cb0', color: '#fff', fontSize: '19px', fontWeight: '700',
      cursor: 'grab', boxShadow: '0 4px 14px rgba(0,0,0,.5)', zIndex: String(Z),
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      userSelect: 'none', touchAction: 'none',
    }, '译');
    fab.title = '消息翻译 v' + VERSION + '（可拖动，点击开面板）';
    fab.setAttribute('data-iirose-tr-fab', '1');
    ui.fab = fab;

    const panel = imp('div', {
      position: 'fixed', left: '20px', top: '40px', width: '320px',
      maxHeight: Math.min(600, Math.max(220, (window.innerHeight || 600) - 40)) + 'px',
      background: '#1e1f26', borderRadius: '10px', boxShadow: '0 4px 24px rgba(0,0,0,.6)',
      zIndex: String(Z), display: 'none', flexDirection: 'column', overflowY: 'auto',
      overflowX: 'hidden', color: '#eee', fontFamily: 'PingFang SC, Microsoft YaHei, sans-serif',
      fontSize: '12px', boxSizing: 'border-box',
    });
    ui.panel = panel;
    panel.setAttribute('data-iirose-tr-panel', '1');

    const title = imp('div', {
      padding: '9px 12px', fontSize: '13px', fontWeight: '700', borderBottom: '1px solid #333',
      display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'grab', userSelect: 'none',
    });
    ui.titleEl = el('span', null, '🌐 消息翻译 v' + VERSION);
    title.appendChild(ui.titleEl);
    const closeBtn = imp('span', {
      cursor: 'pointer', color: '#888', fontSize: '18px', lineHeight: '1', padding: '6px 10px',
      margin: '-6px -6px -6px 0', minWidth: '34px', textAlign: 'center', flexShrink: '0',
    }, '×');
    closeBtn.setAttribute('data-tr-nodrag', '1');
    onPress(closeBtn, () => closePanel());
    title.appendChild(closeBtn);
    panel.appendChild(title);

    // 启用开关
    const enabledRow = toggleRow('enabled', '启用翻译（自动翻非母语消息）', store.conf.enabled, (on) => setEnabled(on));
    ui.enabledRow = enabledRow;
    ui.setEnabledRow = (v) => enabledRow.__setState(v);
    panel.appendChild(enabledRow);

    // 母语
    ui.nativeTitleEl = el('div', { padding: '9px 12px 4px', color: '#8a93a0', fontSize: '11px' }, '我的母语（选一个）');
    panel.appendChild(ui.nativeTitleEl);
    const chips = el('div', { display: 'flex', flexWrap: 'wrap', gap: '6px', padding: '0 12px 8px' });
    ui.chips = chips;
    panel.appendChild(chips);

    // 翻译源
    ui.sourceTitleEl = el('div', { padding: '8px 12px 4px', color: '#8a93a0', fontSize: '11px', borderTop: '1px solid #2a2b33' }, '翻译源');
    panel.appendChild(ui.sourceTitleEl);
    const prov = el('div', { display: 'flex', flexWrap: 'wrap', gap: '6px', padding: '0 12px 8px' });
    ui.prov = prov;
    panel.appendChild(prov);

    // LLM 配置区
    const llmBox = el('div', { display: 'none', padding: '0 12px 8px' });
    ui.llmBox = llmBox;
    function mkInput(placeholder, value, pwd) {
      const inp = el('input', {
        width: '100%', boxSizing: 'border-box', background: '#2a2b33', border: '1px solid #444',
        borderRadius: '5px', color: '#eee', padding: '5px 8px', fontSize: '11px', outline: 'none', marginBottom: '5px',
      });
      inp.placeholder = placeholder;
      inp.value = value || '';
      inp.autocomplete = 'off';
      if (pwd) inp.type = 'password';
      ['keydown', 'keyup', 'keypress'].forEach((ev) => inp.addEventListener(ev, (e) => e.stopPropagation()));
      llmBox.appendChild(inp);
      return inp;
    }
    ui.inpBase = mkInput(t('ph_base', store.conf.target), store.conf.llmBase, false);
    ui.inpKey = mkInput(t('ph_key', store.conf.target), store.conf.llmKey, true);
    ui.inpModel = mkInput(t('ph_model', store.conf.target), store.conf.llmModel, false);
    const inpBase = ui.inpBase, inpKey = ui.inpKey, inpModel = ui.inpModel;
    const saveBtn = el('button', {
      background: '#2b6cb0', color: '#fff', border: 'none', borderRadius: '5px',
      padding: '5px 10px', cursor: 'pointer', fontSize: '11px',
    }, t('save', store.conf.target));
    ui.saveBtn = saveBtn;
    onPress(saveBtn, () => {
      setLlm({ base: inpBase.value, key: inpKey.value, model: inpModel.value });
      setStatus(saveFailed ? t('saveFail', store.conf.target) : t('saved', store.conf.target), saveFailed ? '#ec4141' : '#68b26d');
      setProvider('llm');
    });
    llmBox.appendChild(saveBtn);
    panel.appendChild(llmBox);

    // 状态区
    const status = el('div', { padding: '6px 12px', borderTop: '1px solid #2a2b33', color: '#999', fontSize: '11px', lineHeight: '1.5', wordBreak: 'break-all' }, '');
    ui.status = status;
    panel.appendChild(status);
    const statsEl = el('div', { padding: '0 12px 8px', color: '#7f8794', fontSize: '11px', lineHeight: '1.5' }, '');
    ui.statsEl = statsEl;
    panel.appendChild(statsEl);

    // 阻止站点手势/快捷键吃掉面板内交互（只在冒泡阶段停）
    ['pointerdown', 'mousedown', 'click', 'dblclick', 'touchstart', 'mouseup', 'contextmenu', 'wheel'].forEach((ev) => {
      panel.addEventListener(ev, (e) => { e.stopPropagation(); });
    });

    makeDraggable(panel, title, null, (l, t) => { store.conf.panel = { left: l, top: t }; saveStore(); });
    makeDraggable(fab, fab, () => { togglePanel(); }, (l, t) => { store.conf.fab = { left: l, top: t }; saveStore(); });

    if (!document.body) { document.addEventListener('DOMContentLoaded', attachUi, { once: true }); }
    else attachUi();
    function attachUi() {
      try { document.body.appendChild(fab); document.body.appendChild(panel); } catch (e) { noteError('挂 UI', e); }
    }

    applyLang();
    paintLlmBox();
    updateSaveTimer();
  }

  // 面板界面语言跟随所选母语
  function applyLang() {
    const code = store.conf.target;
    if (ui.titleEl) ui.titleEl.textContent = '🌐 ' + t('title', code) + ' v' + VERSION;
    if (ui.fab) ui.fab.title = t('title', code) + ' v' + VERSION + ' (' + t('enable', code).split('(')[0].trim() + ')';
    if (ui.enabledRow && ui.enabledRow.__setLabel) ui.enabledRow.__setLabel(t('enable', code));
    if (ui.nativeTitleEl) ui.nativeTitleEl.textContent = t('native', code);
    if (ui.sourceTitleEl) ui.sourceTitleEl.textContent = t('source', code);
    if (ui.inpBase) ui.inpBase.placeholder = t('ph_base', code);
    if (ui.inpKey) ui.inpKey.placeholder = t('ph_key', code);
    if (ui.inpModel) ui.inpModel.placeholder = t('ph_model', code);
    if (ui.saveBtn) ui.saveBtn.textContent = t('save', code);
    paintChips();
    paintProviders();
    refreshStatus();
  }

  function paintChips() {
    if (!ui.chips) return;
    ui.chips.innerHTML = '';
    for (let i = 0; i < LANGS.length; i++) {
      const L = LANGS[i];
      ui.chips.appendChild(chip(L.name, store.conf.target === L.code, () => setTarget(L.code)));
    }
  }
  function paintProviders() {
    if (!ui.prov) return;
    ui.prov.innerHTML = '';
    for (let i = 0; i < PROVIDERS.length; i++) {
      const P = PROVIDERS[i];
      ui.prov.appendChild(chip(t('prov_' + P.id, store.conf.target), store.conf.provider === P.id, () => { setProvider(P.id); paintLlmBox(); }));
    }
    paintLlmBox();
  }
  function paintLlmBox() {
    if (ui.llmBox) ui.llmBox.style.display = store.conf.provider === 'llm' ? 'block' : 'none';
  }
  function setStatus(t, color) {
    if (!ui.status) return;
    ui.status.textContent = t;
    ui.status.style.color = color || '#999';
  }
  let statusTimer = null;
  function refreshStatus() {
    if (statusTimer) return;
    statusTimer = setTimeout(() => {
      statusTimer = null;
      if (!ui.status || !ui.statsEl) return;
      const c = store.conf;
      const state = c.enabled ? t('on', c.target) : t('off', c.target);
      let line = state + ' · ' + t('nativeW', c.target) + ' ' + langName(c.target) + ' · ' + t('sourceW', c.target) + ' ' + t('prov_' + c.provider, c.target);
      if (saveFailed) line += ' · ' + t('saveWarn', c.target);
      ui.status.textContent = line;
      ui.status.style.color = c.enabled ? '#9fb0c4' : '#d0a04a';
      ui.statsEl.textContent = t('tr', c.target) + ' ' + stats.translated + ' · ' + t('skip', c.target) + ' ' + stats.skipped +
        ' · ' + t('fail', c.target) + ' ' + stats.failed +
        ' · ' + t('cache', c.target) + ' ' + stats.cacheHits + ' · ' + t('queue', c.target) + ' ' + (Q.length + inflight) +
        (lastError ? (' · ' + t('lastErr', c.target) + ': ' + lastError) : '');
      if (ui.chips) {
        const kids = ui.chips.children;
        for (let i = 0; i < kids.length && i < LANGS.length; i++) {
          const on = LANGS[i].code === c.target;
          kids[i].style.background = on ? '#2b6cb0' : '#2a2b33';
          kids[i].style.color = on ? '#fff' : '#c9c9d0';
          kids[i].style.borderColor = on ? '#2b6cb0' : '#3a3b44';
        }
      }
      if (ui.prov) {
        const ps = ui.prov.children;
        for (let i = 0; i < ps.length && i < PROVIDERS.length; i++) {
          const on = PROVIDERS[i].id === c.provider;
          ps[i].style.background = on ? '#2b6cb0' : '#2a2b33';
          ps[i].style.color = on ? '#fff' : '#c9c9d0';
          ps[i].style.borderColor = on ? '#2b6cb0' : '#3a3b44';
        }
      }
    }, 60);
  }
  let saveTimer = null;
  function updateSaveTimer() {
    if (saveTimer) clearInterval(saveTimer);
    saveTimer = setInterval(() => { try { if (store.conf.enabled) rescanAll(); } catch (e) { noteError('定时补扫', e); } }, 5000);
  }

  function placePanel() {
    if (!ui.panel) return;
    const p = ui.panel;
    p.style.display = 'flex';
    const w = 320;
    const h = p.offsetHeight || 400;
    const want = store.conf.panel ? { left: store.conf.panel.left, top: store.conf.panel.top }
      : { left: (window.innerWidth || 800) - w - 20, top: Math.min(60, Math.max(8, (window.innerHeight || 600) - 400)) };
    const pos = clampToViewport(want.left, want.top, w, h);
    p.style.left = pos.left + 'px';
    p.style.top = pos.top + 'px';
  }
  function openPanel() { if (!ui.panel) return; placePanel(); refreshStatus(); }
  function closePanel() { if (ui.panel) ui.panel.style.display = 'none'; }
  function togglePanel() {
    if (!ui.panel) return;
    if (ui.panel.style.display === 'none' || !ui.panel.style.display) openPanel(); else closePanel();
  }

  function onResize() {
    try {
      if (ui.fab) {
        const p = clampToViewport(ui.fab.offsetLeft, ui.fab.offsetTop, FAB_SIZE, FAB_SIZE);
        ui.fab.style.left = p.left + 'px'; ui.fab.style.top = p.top + 'px';
      }
      if (ui.panel && ui.panel.style.display !== 'none') placePanel();
    } catch (e) { }
  }

  /* ---- 启动 ---- */
  function boot() {
    if (!document.body) {
      // 页面重建期间 readyState 可能已是 complete，body 还没回来
      try {
        const ob = new MutationObserver(() => {
          if (!document.body) return;
          ob.disconnect();
          boot();
        });
        ob.observe(document, { childList: true, subtree: true });
      } catch (e) { noteError('等 body', e); }
      return;
    }
    try {
      loadStore();
      buildUi();
    } catch (e) {
      // 让 loader 能重试：不能留下指向失败实例的 API
      if (window.__IIROSE_TRANSLATE__ === api) { try { delete window.__IIROSE_TRANSLATE__; } catch (_) { window.__IIROSE_TRANSLATE__ = undefined; } }
      noteError('启动', e);
      throw e;
    }
    try { window.__IIROSE_TRANSLATE_INITED__ = true; } catch (e) { }
    try { startObserver(); } catch (e) { noteError('观察者', e); }
    try { rescanAll(); } catch (e) { noteError('首轮扫描', e); }
    try {
      window.addEventListener('resize', onResize);
      window.addEventListener('orientationchange', onResize);
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePanel(); });
    } catch (e) { }
    log('v' + VERSION + ' 已加载（母语 ' + store.conf.target + '，源 ' + store.conf.provider + '，存储 ' + storageLabel() + '）');
  }

  function whenReady() {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
    else boot();
  }

  /* ---- 对外接口 / 诊断 ---- */
  function diagText() {
    const rows = getRows();
    const lines = [];
    lines.push('v' + VERSION + ' · 存储 ' + storageLabel());
    lines.push('enabled=' + store.conf.enabled + ' target=' + store.conf.target + ' provider=' + store.conf.provider);
    lines.push('rows=' + rows.length + ' lines=' + document.querySelectorAll('.' + LINE_CLASS).length);
    lines.push('queue=' + Q.length + ' inflight=' + inflight + ' cache=' + cache.size);
    lines.push('translated=' + stats.translated + ' skipped=' + stats.skipped + ' failed=' + stats.failed +
      ' requests=' + stats.requests + ' cacheHits=' + stats.cacheHits);
    lines.push('lastError=' + (lastError || '(无)'));
    return lines.join('\n');
  }
  function dumpRows() {
    const rows = getRows();
    const out = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      out.push({
        text: textOfRow(r).slice(0, 80),
        hasLine: rowHasLine(r),
        key: r.__trKey || '',
        lineText: rowHasLine(r) ? cleanChatText(r.__trLine.textContent || '') : '',
      });
    }
    return out;
  }

  let api = null;
  api = window.__IIROSE_TRANSLATE__ = {
    version: VERSION,
    storageMode: storageMode,
    get conf() { return store.conf; },
    setEnabled: setEnabled,
    setTarget: setTarget,
    setProvider: setProvider,
    setLlm: setLlm,
    translateNow: function (text) { return doTranslate(String(text || ''), store.conf.target, store.conf); },
    rescan: rescanAll,
    openPanel: openPanel,
    closePanel: closePanel,
    diagText: diagText,
    _diag: {
      stats: function () { return Object.assign({ queue: Q.length, inflight: inflight, cache: cache.size, lastError: lastError, rows: getRows().length }, stats); },
      rows: dumpRows,
      dumpRows: dumpRows,
      text: diagText,
      defaultFabPos: defaultFabPos,
      cacheKeys: function () { return Array.from(cache.keys()); },
    },
  };

  whenReady();
})();
