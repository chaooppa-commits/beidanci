(() => {
  const SHEET_API_URL = 'https://script.google.com/macros/s/AKfycbwDhVp0PtAz6jMCQ36Ve4-7t0bIJ4aP6SzKr0loBdNovfYjBNeRUz5jBVhFHkA2i5h4SQ/exec';
  const SHEET_CACHE_KEY = 'root-memory-sheet-cache-v1';
  const SHEET_CACHE_TTL = 10 * 60 * 1000;

  let ALL_CARDS = window.CARDS || window.WORDS || [];
  let ROOT_MAP = new Map();

  function rootNumber(value) {
    const match = String(value || '').match(/\d+/);
    return match ? Number(match[0]) : Number.MAX_SAFE_INTEGER;
  }

  function compareRootNo(a, b) {
    const numA = rootNumber(a);
    const numB = rootNumber(b);
    if (numA !== numB) return numA - numB;
    return String(a).localeCompare(String(b), 'en');
  }

  function normalizeRootNo(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    const match = raw.match(/\d+/);
    return match ? String(Number(match[0])).padStart(3, '0') : raw;
  }

  function buildRootMap(cards) {
    const map = new Map();
    cards.forEach(item => {
      const rootNo = normalizeRootNo(item.root_no);
      if (!rootNo) return;
      item.root_no = rootNo;
      if (!map.has(rootNo)) {
        map.set(rootNo, {
          no: rootNo,
          root: item.root,
          meaning: item.root_meaning,
          cards: []
        });
      }
      map.get(rootNo).cards.push(item);
    });
    return map;
  }

  ROOT_MAP = buildRootMap(ALL_CARDS);

  let ROOTS = [...ROOT_MAP.values()].sort((a, b) => compareRootNo(a.no, b.no));
  const FAV_KEY = 'root-memory-favorites-v2';
  const ROOT_IMAGES_KEY = 'root-memory-images-v1';
  const ROOT_IMAGERY_KEY = 'root-memory-imagery-v1';
  const cloudImageCache = new Map();
  const cloudAudioCache = new Map();
  const FAV = new Set(JSON.parse(localStorage.getItem(FAV_KEY) || '[]'));
  const ROOT_IMAGES = JSON.parse(localStorage.getItem(ROOT_IMAGES_KEY) || '{}');
  const ROOT_IMAGERY = JSON.parse(localStorage.getItem(ROOT_IMAGERY_KEY) || '{}');
  const SHEET_ROOT_META = {};
  let sheetLoaded = false;
  let sheetLoading = false;

  const state = {
    view: 'home',
    mode: 'root',
    rootNo: '001',
    index: 0,
    list: [],
    exploded: false,
    animating: false,
    readerTab: 'overview'
  };

  const $ = sel => document.querySelector(sel);
  const homeView = $('#homeView');
  const readerView = $('#readerView');
  const quizView = $('#quizView');
  const rootGrid = $('#rootGrid');
  const learnModeBtn = $('#learnModeBtn');
  const quizModeBtn = $('#quizModeBtn');
  const rootSectionTitle = $('#rootSectionTitle');
  const rootSectionHint = $('#rootSectionHint');
  const favCount = $('#favCount');
  const totalCount = $('#totalCount');
  const rootCount = $('#rootCount');
  const card = $('#wordCard');
  const cardStage = $('.card-stage');
  const cardMeta = $('#cardMeta');
  const wordFullEl = $('#wordFull');
  const wordExplodedEl = $('#wordExploded');
  const wordStageEl = $('#wordStage');
  const explodeBtn = $('#explodeBtn');
  const speakWordBtn = $('#speakWordBtn');
  const speakExampleBtn = $('#speakExampleBtn');
  const meaningEl = $('#wordMeaning');
  const exampleBox = $('#exampleBox');
  const exampleEn = $('#exampleEn');
  const exampleZh = $('#exampleZh');
  const derivativeBox = $('#derivativeBox');
  const derivativeTitle = $('#derivativeTitle');
  const derivativeList = $('#derivativeList');
  const progressBar = $('#progressBar');
  const positionText = $('#positionText');
  const readerTitle = $('#readerTitle');
  const readerSub = $('#readerSub');
  const favBtn = $('#favBtn');
  const nextRootBtn = $('#nextRootBtn');
  const overviewModeBtn = $('#overviewModeBtn');
  const cardModeBtn = $('#cardModeBtn');
  const overviewPane = $('#overviewPane');
  const cardPane = $('#cardPane');
  const overviewList = $('#overviewList');
  const overviewRootTitle = $('#overviewRootTitle');
  const rootImage = $('#rootImage');
  const uploadImageBtn = $('#uploadImageBtn');
  const rootImageInput = $('#rootImageInput');
  const rootImagery = $('#rootImagery');
  const imageryStatus = $('#imageryStatus');
  const toast = $('#toast');
  const audioPlayBtn = $('#audioPlayBtn');
  const audioPlayIcon = $('#audioPlayIcon');
  const audioSettingsBtn = $('#audioSettingsBtn');
  const audioSettingsPanel = $('#audioSettingsPanel');
  const audioSettingsClose = $('#audioSettingsClose');
  const audioLoopMode = $('#audioLoopMode');
  const audioOrderMode = $('#audioOrderMode');
  const audioRepeatCount = $('#audioRepeatCount');
  const quizTitle = $('#quizTitle');
  const quizSub = $('#quizSub');
  const quizProgressText = $('#quizProgressText');
  const quizProgressBar = $('#quizProgressBar');
  const quizType = $('#quizType');
  const quizQuestion = $('#quizQuestion');
  const quizOptions = $('#quizOptions');
  const quizFeedback = $('#quizFeedback');
  const quizNextBtn = $('#quizNextBtn');
  const quizResult = $('#quizResult');
  const resultScore = $('#resultScore');
  const resultTitle = $('#resultTitle');
  const resultDesc = $('#resultDesc');

  const QUIZ_SIZE = 10;
  const quizState = {
    mode: 'learn',
    rootNo: '001',
    questions: [],
    index: 0,
    selected: null,
    correctCount: 0,
    answered: false
  };

  function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, s => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[s]));
  }

  function saveFavorites() {
    localStorage.setItem(FAV_KEY, JSON.stringify([...FAV]));
    renderHome();
    updateFavButton();
  }

  function saveRootImages() {
    try {
      localStorage.setItem(ROOT_IMAGES_KEY, JSON.stringify(ROOT_IMAGES));
      return true;
    } catch (error) {
      showToast('图片太大，浏览器本地存储失败');
      return false;
    }
  }

  function normalizeImageUrl(imageUrl, fileId) {
    const directUrl = String(imageUrl || '').trim();
    if (directUrl && !/^https?:\/\/script\.google\.com\/macros\/s\/[^/]*\/exec\?[^#]*file_id=/.test(directUrl)) {
      return directUrl;
    }

    const fallbackFileId = String(fileId || '').trim();
    if (fallbackFileId) {
      return `${SHEET_API_URL}?type=image&file_id=${encodeURIComponent(fallbackFileId)}`;
    }

    return directUrl;
  }

  async function loadCloudImage(imageUrl) {
    if (!imageUrl) return '';
    if (/^data:image\//.test(imageUrl)) return imageUrl;
    if (!/^https?:\/\/script\.google\.com\/macros\/s\/[^/]*\/exec\?[^#]*type=image/.test(imageUrl)) {
      return imageUrl;
    }

    if (cloudImageCache.has(imageUrl)) return cloudImageCache.get(imageUrl);

    const promise = fetch(imageUrl, { cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const text = (await response.text()).trim();
        if (!text.startsWith('data:image/')) {
          throw new Error(text || '图片接口未返回图片数据');
        }
        return text;
      })
      .catch(error => {
        cloudImageCache.delete(imageUrl);
        throw error;
      });

    cloudImageCache.set(imageUrl, promise);
    return promise;
  }

  async function postSheetAction(action, payload) {
    const response = await fetch(SHEET_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, ...payload })
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!data.ok) throw new Error(data.error || '云端保存失败');
    return data;
  }

  async function saveRootImagery(showMessage = false) {
    if (!state.rootNo) return false;
    const value = rootImagery.value.trim();
    if (value) ROOT_IMAGERY[state.rootNo] = value;
    else delete ROOT_IMAGERY[state.rootNo];

    try {
      localStorage.setItem(ROOT_IMAGERY_KEY, JSON.stringify(ROOT_IMAGERY));
    } catch (error) {
      imageryStatus.textContent = '本机保存失败：浏览器存储空间不足';
      imageryStatus.classList.remove('saved');
      return false;
    }

    try {
      imageryStatus.textContent = '正在同步到 Google Sheets…';
      imageryStatus.classList.remove('saved');
      await postSheetAction('saveImagery', {
        root_no: state.rootNo,
        imagery: value
      });
      if (SHEET_ROOT_META[state.rootNo]) {
        SHEET_ROOT_META[state.rootNo].imagery = value;
        SHEET_ROOT_META[state.rootNo].updated_at = new Date().toISOString();
      }
      imageryStatus.textContent = '已同步到 Google Sheets';
      imageryStatus.classList.add('saved');
      if (showMessage) showToast('意象已保存');
      return true;
    } catch (error) {
      imageryStatus.textContent = '已保存到本机；云端同步失败，稍后可重试';
      imageryStatus.classList.add('saved');
      console.warn('意象云端保存失败：', error);
      return true;
    }
  }

  function normalizeSheetRow(row) {
    const normalized = {};
    Object.entries(row || {}).forEach(([key, value]) => {
      normalized[String(key).trim()] = value === null || value === undefined ? '' : String(value).trim();
    });
    return normalized;
  }

  function parseParts(partsText, decomposition) {
    if (Array.isArray(partsText) && partsText.length) return partsText;
    const raw = String(partsText || '').trim();
    if (!raw) return [];

    if (raw.startsWith('[')) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      } catch (error) {
        // 继续按分隔文本处理。
      }
    }

    // Sheets 中保存的是受控词素 HTML，例如：
    // <span class="p-prefix">re-</span><span class="p-root">fer</span>
    if (/<span\b[^>]*class="[^"]*\bp-(?:prefix|root|suffix)\b[^"]*"[^>]*>[\s\S]*?<\/span>/i.test(raw)) {
      const wrapper = document.createElement('div');
      wrapper.innerHTML = raw;
      return [...wrapper.querySelectorAll('span')].map(span => {
        const className = String(span.className || '');
        const type = className.includes('p-prefix')
          ? '前缀'
          : className.includes('p-suffix')
            ? '后缀'
            : '词根';
        return {
          text: span.textContent.trim(),
          type,
          meaning: ''
        };
      }).filter(part => part.text);
    }

    return raw.split(/\s*;\s*/).filter(Boolean).map(item => {
      const match = item.match(/^(.+?)\|(前缀|词根|后缀)(?:\|(.+))?$/);
      if (match) {
        return {
          text: match[1],
          type: match[2],
          meaning: match[3] || ''
        };
      }
      return { text: item, type: '', meaning: '' };
    });
  }

  function parseDerivatives(derivativesText) {
    const raw = String(derivativesText || '').trim();
    if (!raw) return [];

    if (raw.startsWith('[')) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.map(item => typeof item === 'string'
            ? { word: item, info: '' }
            : {
                word: item.word || item.derivative || '',
                info: item.info || item.meaning || item.word_meaning || ''
              }
          ).filter(item => item.word);
        }
      } catch (error) {
        // 继续按分隔文本处理。
      }
    }

    return raw.split(/\s*;\s*/).filter(Boolean).map(item => {
      const match = item.match(/^([A-Za-z][A-Za-z'-]*)\s*(.*)$/);
      return {
        word: match ? match[1] : item,
        info: match ? match[2] : ''
      };
    });
  }

  function normalizeWord(row) {
    const item = normalizeSheetRow(row);
    const rootNo = normalizeRootNo(item.root_no);
    return {
      id: item.card_id || item.word_id || '',
      card_id: item.card_id || item.word_id || '',
      root_no: rootNo,
      root: item.root || '',
      root_meaning: item.root_meaning || '',
      card_type: item.card_type || item.type || item.word_type || '母词',
      parent_word: item.parent_word || '',
      word: item.word || '',
      word_meaning: item.word_meaning || '',
      decomposition: item.decomposition || '',
      parts: parseParts(item.parts || item.decomposition, item.decomposition),
      derivatives: parseDerivatives(item.derivatives || item.derivative_words),
      example_en: item.example_en || '',
      example_zh: item.example_zh || ''
    };
  }

  function normalizeRoot(row) {
    const item = normalizeSheetRow(row);
    return {
      no: normalizeRootNo(item.root_no),
      root: item.root || '',
      meaning: item.root_meaning || '',
      imagery: item.imagery || '',
      image_url: item.image_url || '',
      image_file_id: item.image_file_id || '',
      image_status: item.image_status || '',
      audio_url: item.audio_url || item.audio_link || item.audio || '',
      audio_file_id: item.audio_file_id || item.audio_id || '',
      updated_at: item.updated_at || ''
    };
  }

  function applySheetData(data) {
    const words = Array.isArray(data.words) ? data.words.map(normalizeWord).filter(item => item.root_no && item.word) : [];
    const roots = Array.isArray(data.roots) ? data.roots.map(normalizeRoot).filter(item => item.no) : [];

    roots.forEach(root => {
      const previous = SHEET_ROOT_META[root.no] || {};
      SHEET_ROOT_META[root.no] = {
        ...previous,
        ...root,
        imagery: root.imagery || previous.imagery || '',
        image_url: root.image_url || previous.image_url || '',
        image_file_id: root.image_file_id || previous.image_file_id || '',
        audio_url: root.audio_url || previous.audio_url || '',
        audio_file_id: root.audio_file_id || previous.audio_file_id || ''
      };
      if (root.imagery && !ROOT_IMAGERY[root.no]) ROOT_IMAGERY[root.no] = root.imagery;
      if (root.image_file_id) {
        ROOT_IMAGES[root.no] = normalizeImageUrl(root.image_url, root.image_file_id);
      } else if (root.image_url && !ROOT_IMAGES[root.no]) {
        ROOT_IMAGES[root.no] = root.image_url;
      }
    });

    if (words.length) {
      ALL_CARDS = words;
      ROOT_MAP = buildRootMap(ALL_CARDS);
      ROOTS.length = 0;
      ROOTS.push(...[...ROOT_MAP.values()].sort((a, b) => compareRootNo(a.no, b.no)));
    }

    if (state.rootNo) {
      state.rootNo = normalizeRootNo(state.rootNo);
    }

    sheetLoaded = true;
    renderHome();
    if (state.view === 'reader' && state.rootNo) {
      if (state.readerTab === 'overview') renderOverview();
      else renderCard();
    }
  }

  function readSheetCache() {
    try {
      const cached = JSON.parse(localStorage.getItem(SHEET_CACHE_KEY) || 'null');
      if (!cached || !cached.data || Date.now() - cached.savedAt > SHEET_CACHE_TTL) return null;
      return cached.data;
    } catch (error) {
      return null;
    }
  }

  function writeSheetCache(data) {
    try {
      localStorage.setItem(SHEET_CACHE_KEY, JSON.stringify({
        savedAt: Date.now(),
        data
      }));
    } catch (error) {
      // 缓存失败不影响当前会话。
    }
  }

  async function loadSheetData(force = false) {
    if (sheetLoading) return;
    if (sheetLoaded && !force) return;

    const cached = readSheetCache();
    if (cached) applySheetData(cached);

    sheetLoading = true;
    try {
      const response = await fetch(`${SHEET_API_URL}?type=all`, {
        method: 'GET',
        cache: 'no-store'
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (!data.ok) throw new Error(data.error || '表格接口返回失败');
      applySheetData(data);
      writeSheetCache(data);
    } catch (error) {
      // 外网或权限异常时继续使用本地数据和缓存。
      console.warn('Google Sheets 加载失败，已使用本地数据：', error);
    } finally {
      sheetLoading = false;
    }
  }

  function partClass(type) {
    if (type === '前缀') return 'p-prefix';
    if (type === '后缀') return 'p-suffix';
    return 'p-root';
  }

  function partsHtml(parts, fallback = '') {
    const parsedParts = Array.isArray(parts) && parts.length
      ? parts
      : parseParts(fallback, fallback);

    if (parsedParts.length) {
      return parsedParts.map(part =>
        `<span class="${partClass(part.type)}">${escapeHtml(part.text)}</span>`
      ).join(' ');
    }

    const raw = String(fallback || '');
    // 仅放行受控词素标签，避免普通文本被当成 HTML 注入。
    return /^(?:\s*<span\b[^>]*class="[^"]*\bp-(?:prefix|root|suffix)\b[^"]*"[^>]*>[\s\S]*?<\/span>\s*)+$/.test(raw)
      ? raw
      : escapeHtml(raw);
  }

  function partsForDerivative(mother, derivativeWord) {
    const standalone = state.list.find(card =>
      card.card_type === '派生词' && card.word === derivativeWord && card.parent_word === mother.word
    );
    const parts = standalone?.parts?.length ? standalone.parts : mother.parts;
    const fallback = standalone?.decomposition || mother.decomposition || '';
    return partsHtml(parts, fallback);
  }

  function renderOverview() {
    state.rootNo = normalizeRootNo(state.rootNo);
    const root = ROOT_MAP.get(state.rootNo);
    if (!root) return;

    const sheetMeta = SHEET_ROOT_META[root.no] || {};
    readerTitle.textContent = `${root.no} · ${root.root}`;
    readerSub.textContent = root.meaning;
    overviewRootTitle.textContent = `${root.no} · ${root.root}（${root.meaning}）`;
    rootImagery.value = ROOT_IMAGERY[root.no] || sheetMeta.imagery || '';
    imageryStatus.textContent = sheetLoaded
      ? '已从 Google Sheets 读取；编辑后先保存在本机'
      : '自动保存到本机；接入表格后同步到 Google Sheets';
    imageryStatus.classList.remove('saved');
    const imageFileId = sheetMeta.image_file_id || '';
    const imageData = imageFileId
      ? ''
      : (ROOT_IMAGES[root.no] || sheetMeta.image_url || '');
    const imageCard = rootImage.closest('.root-image-card');
    const imageUrl = normalizeImageUrl(imageData, imageFileId);

    const showImageError = message => {
      console.warn('图片加载失败：', message);
      rootImage.hidden = true;
      imageCard.classList.remove('has-image');
      imageCard.classList.add('image-load-error');
      const errorTip = imageCard.querySelector('.image-error-tip');
      if (errorTip) {
        errorTip.textContent = message || '图片地址加载失败，请检查 Apps Script 图片读取接口或 Drive 权限';
        errorTip.hidden = false;
      }
    };

    rootImage.onerror = () => {
      showImageError('图片地址加载失败，请检查 Apps Script 图片读取接口或 Drive 权限');
    };

    if (imageUrl) {
      rootImage.removeAttribute('src');
      rootImage.hidden = true;
      imageCard.classList.add('has-image');
      imageCard.classList.remove('image-load-error');
      const errorTip = imageCard.querySelector('.image-error-tip');
      if (errorTip) errorTip.hidden = true;
      uploadImageBtn.setAttribute('aria-label', '替换手绘图片');

      loadCloudImage(imageUrl)
        .then(dataUrl => {
          if (state.rootNo !== root.no) return;
          rootImage.src = dataUrl;
          rootImage.hidden = false;
          rootImage.dispatchEvent(new Event('load', { bubbles: true }));
        })
        .catch(error => showImageError(error.message));
    } else {
      rootImage.removeAttribute('src');
      rootImage.hidden = true;
      imageCard.classList.remove('has-image');
      imageCard.classList.remove('image-load-error');
      const errorTip = imageCard.querySelector('.image-error-tip');
      if (errorTip) errorTip.hidden = true;
      uploadImageBtn.setAttribute('aria-label', '上传手绘图片');
    }

    const motherCards = root.cards.filter(card => {
      const type = String(card.card_type || '').trim();
      return !type || type === '母词' || type === '单词' || type === '主词';
    });
    overviewList.innerHTML = motherCards.length ? motherCards.map(item => {
      const parts = partsHtml(item.parts, item.decomposition);
      const derivatives = item.derivatives?.length
        ? `<div class="overview-derivatives">${item.derivatives.map(d => `
            <div class="overview-derivative">${partsForDerivative(item, d.word)} —— <b>${escapeHtml(d.word)}</b> ${escapeHtml(d.info || '')}</div>
          `).join('')}</div>`
        : '';
      const example = item.example_en
        ? `<div class="overview-example">
             <p class="en">例句：${escapeHtml(item.example_en)}（${escapeHtml(item.example_zh || '')}）</p>
           </div>`
        : '';
      return `
        <article class="overview-word" data-card-index="${root.cards.indexOf(item)}">
          <p class="overview-parts">${parts} —— <b>${escapeHtml(item.word)}</b> ${escapeHtml(item.word_meaning || '')}</p>
          ${derivatives}
          ${example}
          <button class="overview-open-card" type="button" data-open-index="${root.cards.indexOf(item)}">进入该词翻卡学习</button>
        </article>`;
    }).join('') : `
      <div class="overview-empty">
        暂未识别到母词。请检查 Words 表中的“词根编号、单词、卡片类型”字段。
      </div>`;
  }

  function setReaderTab(tab) {
    state.readerTab = tab;
    const overview = tab === 'overview';
    overviewModeBtn.classList.toggle('active', overview);
    cardModeBtn.classList.toggle('active', !overview);
    overviewPane.hidden = !overview;
    cardPane.hidden = overview;
    if (overview) {
      stopSpeaking();
      renderOverview();
    } else {
      pauseAudioPlayback();
      renderCard();
      renderCard();
    }
  }

  function showToast(text) {
    toast.textContent = text;
    toast.classList.add('show');
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => toast.classList.remove('show'), 1500);
  }

  const AUDIO_SETTINGS_KEY = 'root-memory-audio-settings-v1';
  const AUDIO_PLAYBACK_RATE = 0.8;
  const audioPlayer = new Audio();
  audioPlayer.preload = 'metadata';
  audioPlayer.playbackRate = AUDIO_PLAYBACK_RATE;
  let audioQueue = [];
  let audioIndex = 0;
  let audioRepeatLeft = 1;
  let audioPlaying = false;
  let currentAudioObjectUrl = '';
  let audioLoadToken = 0;

  function loadAudioSettings() {
    try {
      return {
        loopMode: 'single',
        orderMode: 'asc',
        repeatCount: 1,
        ...JSON.parse(localStorage.getItem(AUDIO_SETTINGS_KEY) || '{}')
      };
    } catch (error) {
      return { loopMode: 'single', orderMode: 'asc', repeatCount: 1 };
    }
  }

  let audioSettings = loadAudioSettings();

  function saveAudioSettings() {
    localStorage.setItem(AUDIO_SETTINGS_KEY, JSON.stringify(audioSettings));
  }

  function syncAudioSettingsUI() {
    audioLoopMode.value = audioSettings.loopMode;
    audioOrderMode.value = audioSettings.orderMode;
    audioRepeatCount.value = String(audioSettings.repeatCount);
  }

  function normalizeDriveAudioUrl(url, fileId, rootNo = '') {
    const direct = String(url || '').trim();
    const id = String(fileId || '').trim();

    // 有文件 ID 时优先走 Apps Script，避免 Drive 下载接口返回 403/HTML。
    if (id) {
      return `${SHEET_API_URL}?type=audio&file_id=${encodeURIComponent(id)}`;
    }

    if (direct && /^https?:\/\//i.test(direct)) {
      if (/drive\.google\.com\/file\/d\/([^/]+)/i.test(direct)) {
        const matched = direct.match(/drive\.google\.com\/file\/d\/([^/]+)/i);
        return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(matched[1])}`;
      }
      if (/drive\.google\.com\/open\?id=([^&]+)/i.test(direct)) {
        const matched = direct.match(/drive\.google\.com\/open\?id=([^&]+)/i);
        return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(matched[1])}`;
      }
      return direct;
    }

    if (rootNo) return `${SHEET_API_URL}?type=audio&root_no=${encodeURIComponent(normalizeRootNo(rootNo))}`;
    return '';
  }

  function getRootAudioUrl(rootNo) {
    const no = normalizeRootNo(rootNo);
    const meta = SHEET_ROOT_META[no] || {};
    return normalizeDriveAudioUrl(meta.audio_url, meta.audio_file_id, no);
  }

  function getAudioRoots() {
    const roots = ROOTS.map(root => root.no).filter(Boolean);
    return audioSettings.orderMode === 'desc' ? roots.reverse() : roots;
  }

  function setAudioPlayingUI(playing) {
    audioPlaying = playing;
    audioPlayBtn?.classList.toggle('playing', playing);
    audioPlayIcon.innerHTML = playing
      ? '<path d="M7 5h3v14H7V5Zm7 0h3v14h-3V5Z"></path>'
      : '<path d="M8 5.5v13a1 1 0 0 0 1.54.84l10-6.5a1 1 0 0 0 0-1.68l-10-6.5A1 1 0 0 0 8 5.5Z"></path>';
  }

  function revokeAudioObjectUrl() {
    if (currentAudioObjectUrl) {
      URL.revokeObjectURL(currentAudioObjectUrl);
      currentAudioObjectUrl = '';
    }
  }

  function dataUriToBlobUrl(dataUri) {
    const match = String(dataUri || '').match(/^data:(audio\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (!match) throw new Error('无效的音频 data URI');

    const mime = match[1] === 'audio/mp3' ? 'audio/mpeg' : match[1];
    const base64 = match[2].replace(/\s+/g, '');
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }

    const header = Array.from(bytes.slice(0, 4))
      .map(value => value.toString(16).padStart(2, '0'))
      .join(' ');
    const ascii = String.fromCharCode(...bytes.slice(0, 4));
    const looksLikeMp3 = ascii.startsWith('ID3') ||
      (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0);

    console.log('音频二进制检查：', {
      mime,
      bytes: bytes.length,
      header,
      ascii,
      looksLikeMp3
    });

    if (bytes.length < 128 || !looksLikeMp3) {
      throw new Error(`接口返回的不是有效 MP3（${bytes.length} bytes，文件头 ${header}）`);
    }

    const blob = new Blob([bytes], { type: 'audio/mpeg' });
    console.log('音频 Blob：', {
      size: blob.size,
      type: blob.type,
      requestedMime: mime
    });
    return URL.createObjectURL(blob);
  }

  function waitForAudioReady(player, timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
      if (player.readyState >= 3) {
        resolve();
        return;
      }

      const timer = setTimeout(() => {
        cleanup();
        reject(new Error(`音频加载超时，readyState=${player.readyState}`));
      }, timeoutMs);

      function cleanup() {
        clearTimeout(timer);
        player.removeEventListener('canplay', onCanPlay);
        player.removeEventListener('loadedmetadata', onLoadedMetadata);
        player.removeEventListener('error', onError);
      }

      function onCanPlay() {
        cleanup();
        resolve();
      }

      function onLoadedMetadata() {
        if (Number.isFinite(player.duration) && player.duration > 0) {
          cleanup();
          resolve();
        }
      }

      function onError() {
        cleanup();
        reject(new Error(`音频解码失败，code=${player.error ? player.error.code : 'unknown'}`));
      }

      player.addEventListener('canplay', onCanPlay);
      player.addEventListener('loadedmetadata', onLoadedMetadata);
      player.addEventListener('error', onError);
    });
  }

  function stopAudioPlayback(resetQueue = true) {
    audioLoadToken += 1;
    audioPlayer.pause();
    audioPlayer.removeAttribute('src');
    audioPlayer.load();
    revokeAudioObjectUrl();
    if (resetQueue) {
      audioQueue = [];
      audioIndex = 0;
      audioRepeatLeft = 1;
    }
    setAudioPlayingUI(false);
  }

  function pauseAudioPlayback() {
    audioPlayer.pause();
    setAudioPlayingUI(false);
  }

  async function loadCloudAudio(audioUrl) {
    if (!audioUrl) return '';
    if (!/^https?:\/\/script\.google\.com\/macros\/s\/[^/]*\/exec\?[^#]*type=audio/.test(audioUrl)) {
      return audioUrl;
    }
    if (cloudAudioCache.has(audioUrl)) return cloudAudioCache.get(audioUrl);

    const promise = fetch(audioUrl, { cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const text = (await response.text()).trim();
        if (!text.startsWith('data:audio/')) {
          throw new Error(text || '音频接口未返回合法的音频数据');
        }
        return text;
      })
      .catch(error => {
        cloudAudioCache.delete(audioUrl);
        throw error;
      });

    cloudAudioCache.set(audioUrl, promise);
    return promise;
  }

  async function playAudioItem() {
    const item = audioQueue[audioIndex];
    if (!item) {
      stopAudioPlayback();
      return;
    }

    const url = normalizeDriveAudioUrl(item.url, item.fileId, item.no);
    if (!url) {
      showToast(`词根 ${item.no} 尚未配置音频链接`);
      advanceAudio(true);
      return;
    }

    const loadToken = audioLoadToken + 1;
    audioLoadToken = loadToken;
    setAudioPlayingUI(true);
    showToast('正在加载音频...');

    try {
      const dataUri = await loadCloudAudio(url);
      if (loadToken !== audioLoadToken) return;

      revokeAudioObjectUrl();
      const srcToPlay = dataUri.startsWith('data:audio/')
        ? dataUriToBlobUrl(dataUri)
        : dataUri;

      if (srcToPlay !== dataUri) currentAudioObjectUrl = srcToPlay;
      audioPlayer.preload = 'auto';
      audioPlayer.src = srcToPlay;
      audioPlayer.currentTime = 0;
      audioPlayer.playbackRate = AUDIO_PLAYBACK_RATE;
      audioPlayer.load();

      await waitForAudioReady(audioPlayer);
      if (loadToken !== audioLoadToken) return;

      await audioPlayer.play();
      if (loadToken !== audioLoadToken) return;

      console.log('音频已加载：', {
        root: item.no,
        duration: audioPlayer.duration,
        readyState: audioPlayer.readyState,
        src: srcToPlay.startsWith('blob:') ? 'blob:' : srcToPlay
      });
    } catch (error) {
      if (loadToken !== audioLoadToken) return;
      console.warn('音频播放失败：', error);
      showToast(`音频加载或播放失败：${error.message || error}`);
      stopAudioPlayback();
    }
  }

  function advanceAudio(skipCurrent = false) {
    if (!audioQueue.length) return;
    if (!skipCurrent) {
      audioRepeatLeft -= 1;
      if (audioRepeatLeft > 0) {
        playAudioItem();
        return;
      }
    }

    if (audioIndex < audioQueue.length - 1) {
      audioIndex += 1;
      audioRepeatLeft = audioSettings.repeatCount;
      playAudioItem();
      return;
    }

    if (audioSettings.loopMode === 'all') {
      audioIndex = 0;
      audioRepeatLeft = audioSettings.repeatCount;
      playAudioItem();
      return;
    }

    stopAudioPlayback();
  }

  function startCurrentRootAudio() {
    const currentNo = normalizeRootNo(state.rootNo);
    const currentUrl = getRootAudioUrl(currentNo);
    if (!currentUrl) {
      showToast('当前词根还没有音频链接；可填写 audio_url/audio_file_id，或在脚本中配置音频文件夹');
      return;
    }

    // 先作废旧队列和异步加载，避免切换词根后仍播放上一条。
    audioLoadToken += 1;
    audioPlayer.pause();
    audioPlayer.removeAttribute('src');
    audioPlayer.load();
    revokeAudioObjectUrl();

    audioQueue = [{
      no: currentNo,
      url: SHEET_ROOT_META[currentNo]?.audio_url || '',
      fileId: SHEET_ROOT_META[currentNo]?.audio_file_id || ''
    }];
    audioIndex = 0;
    audioRepeatLeft = audioSettings.repeatCount;
    playAudioItem();
  }

  function startAllAudio() {
    const roots = getAudioRoots();
    audioQueue = roots.map(no => {
      const meta = SHEET_ROOT_META[no] || {};
      return {
        no,
        url: meta.audio_url || '',
        fileId: meta.audio_file_id || ''
      };
    }).filter(item => item.url || item.fileId);

    if (!audioQueue.length) {
      showToast('还没有可用的音频链接');
      return;
    }
    audioIndex = 0;
    audioRepeatLeft = audioSettings.repeatCount;
    playAudioItem();
  }

  function toggleAudioPlayback() {
    const currentNo = normalizeRootNo(state.rootNo);
    const currentItem = audioQueue[audioIndex];
    const isCurrentQueue = currentItem && normalizeRootNo(currentItem.no) === currentNo;

    if (audioPlaying) {
      pauseAudioPlayback();
      return;
    }

    // 只有当前队列确实属于当前词根时，才恢复播放。
    if (audioPlayer.src && audioQueue.length && isCurrentQueue) {
      audioPlayer.playbackRate = AUDIO_PLAYBACK_RATE;
      audioPlayer.play().catch(() => showToast('音频无法播放，请检查链接权限'));
      setAudioPlayingUI(true);
      return;
    }

    if (audioSettings.loopMode === 'all') startAllAudio();
    else startCurrentRootAudio();
  }

  function handleAudioEnded() {
    advanceAudio(false);
  }

  function stopSpeaking() {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    speakWordBtn?.classList.remove('speaking');
    speakExampleBtn?.classList.remove('speaking');
  }

  function speakText(text, button, rate = 0.75) {
    if (!('speechSynthesis' in window)) {
      showToast('当前浏览器不支持语音朗读');
      return;
    }
    stopSpeaking();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    utterance.rate = rate;
    utterance.pitch = 1;
    const voices = window.speechSynthesis.getVoices();
    const enVoice = voices.find(v => v.lang === 'en-US' && /Samantha|Google|Natural|Female/i.test(v.name))
      || voices.find(v => v.lang?.startsWith('en'));
    if (enVoice) utterance.voice = enVoice;
    utterance.onstart = () => button?.classList.add('speaking');
    utterance.onend = utterance.onerror = () => button?.classList.remove('speaking');
    window.speechSynthesis.speak(utterance);
  }

  function renderHome() {
    totalCount.textContent = ALL_CARDS.length;
    rootCount.textContent = ROOTS.length;
    favCount.textContent = FAV.size;
    rootGrid.innerHTML = ROOTS.map(r => {
      const favWords = r.cards.filter(w => FAV.has(w.id)).length;
      return `
        <button class="root-tag ${favWords ? 'favorite' : ''}" data-root="${r.no}">
          <span class="no">${r.no}</span>
          <span class="root">${escapeHtml(r.root)}</span>
          <span class="mean">${escapeHtml(r.meaning)} · ${r.cards.length} 卡${favWords ? ` · ♥ ${favWords}` : ''}</span>
        </button>`;
    }).join('');
  }

  function showView(name) {
    state.view = name;
    homeView.classList.toggle('active', name === 'home');
    readerView.classList.toggle('active', name === 'reader');
    quizView.classList.toggle('active', name === 'quiz');
    document.body.classList.toggle('reader-locked', name === 'reader');
    if (name !== 'reader') {
      pauseAudioPlayback();
      window.scrollTo({ top: 0 });
    }
  }

  function setMode(mode) {
    quizState.mode = mode;
    learnModeBtn.classList.toggle('active', mode === 'learn');
    quizModeBtn.classList.toggle('active', mode === 'quiz');
    rootSectionTitle.textContent = mode === 'quiz' ? '选择测试词根' : '选择词根';
    rootSectionHint.textContent = mode === 'quiz' ? '点击标签开始 10 题' : '点击标签进入';
    renderHome();
  }

  function getCurrentList() {
    if (state.mode === 'favorites') {
      return ALL_CARDS.filter(w => FAV.has(w.id));
    }
    const rootNo = normalizeRootNo(state.rootNo);
    return ROOT_MAP.get(rootNo)?.cards || [];
  }

  function openRoot(rootNo) {
    saveRootImagery();
    const nextRootNo = normalizeRootNo(rootNo);
    const currentRootNo = normalizeRootNo(state.rootNo);

    // 切换到另一个词根时，停止旧音频并清空旧队列。
    if (nextRootNo !== currentRootNo) {
      stopAudioPlayback();
    }

    state.mode = 'root';
    state.rootNo = nextRootNo;
    state.index = 0;
    state.exploded = false;
    state.list = getCurrentList();
    showView('reader');
    setReaderTab('overview');
  }

  function openFavorites() {
    state.mode = 'favorites';
    state.index = 0;
    state.exploded = false;
    state.list = getCurrentList();
    showView('reader');
    setReaderTab('card');
    if (!state.list.length) renderEmptyFavorites();
    else renderCard();
  }

  function renderEmptyFavorites() {
    removeSkeleton();
    readerTitle.textContent = '收藏夹';
    readerSub.textContent = '还没有收藏单词';
    card.innerHTML = `
      <div class="empty">
        <b>收藏夹是空的</b>
        进入任意词根，点击右上角爱心即可收藏。
      </div>`;
    progressBar.style.width = '0%';
    positionText.textContent = '0 / 0';
    nextRootBtn.classList.remove('show');
    favBtn.style.display = 'none';
    overviewList.innerHTML = '';
  }

  function updateFavButton() {
    const item = state.list[state.index];
    if (!item) return;
    const active = FAV.has(item.id);
    favBtn.classList.toggle('active', active);
    favBtn.textContent = active ? '♥' : '♡';
    favBtn.setAttribute('aria-label', active ? '取消收藏' : '收藏');
  }

  function renderWordParts(item) {
    wordFullEl.textContent = item.word;
    if (!item.parts?.length) {
      wordExplodedEl.innerHTML = `<span class="word-part root"><span class="part-text">${escapeHtml(item.word)}</span><span class="part-meaning">${escapeHtml(item.root_meaning || '')}</span></span>`;
      return;
    }
    wordExplodedEl.innerHTML = item.parts.map(part => {
      const cls = part.type === '前缀' ? 'prefix' : part.type === '后缀' ? 'suffix' : 'root';
      const meaning = part.meaning || part.type;
      return `
        <span class="word-part ${cls}">
          <span class="part-text">${escapeHtml(part.text)}</span>
          <span class="part-meaning">${escapeHtml(part.type)}：${escapeHtml(meaning)}</span>
        </span>`;
    }).join('');
  }

  function updatePivot() {
    const cardRect = card.getBoundingClientRect();
    const buttonRect = explodeBtn.getBoundingClientRect();
    if (!cardRect.height || !buttonRect.height) return;
    const pivotY = ((buttonRect.top + buttonRect.height / 2 - cardRect.top) / cardRect.height) * 100;
    card.style.setProperty('--pivot-y', `${pivotY}%`);
  }

  function showSkeleton(animate = true) {
    card.style.visibility = 'hidden';
    const existing = cardStage.querySelector('.card-skeleton');
    if (existing) existing.remove();

    const skeleton = document.createElement('div');
    skeleton.className = `card-skeleton${animate ? ' skeleton-enter' : ''}`;
    skeleton.style.setProperty('--pivot-y', card.style.getPropertyValue('--pivot-y') || '78%');
    skeleton.innerHTML = `
      <div class="sk-line w40"></div>
      <div class="sk-line sk-word"></div>
      <div class="sk-box"></div>
      <div class="sk-box"></div>
      <div class="sk-line w50"></div>
      <div class="sk-button"></div>
    `;
    cardStage.appendChild(skeleton);
    return skeleton;
  }

  function removeSkeleton() {
    const skeleton = cardStage.querySelector('.card-skeleton');
    if (skeleton) {
      skeleton.classList.add('skeleton-leave');
      window.setTimeout(() => skeleton.remove(), 300);
    }
    card.style.visibility = '';
  }

  function renderCard(direction = '') {
    stopSpeaking();
    state.list = getCurrentList();
    if (!state.list.length) {
      removeSkeleton();
      renderEmptyFavorites();
      return;
    }

    const item = state.list[state.index];
    state.exploded = false;
    card.classList.remove('exploded', 'swing-next', 'swing-prev', 'card-entering');
    card.style.transform = '';
    card.style.opacity = '';
    card.style.transition = '';
    card.querySelector('.card-scroll')?.scrollTo({ top: 0 });
    removeSkeleton();
    requestAnimationFrame(() => {
      updatePivot();
      card.classList.add('card-entering');
    });

    const typeLabel = item.card_type === '派生词' ? '派生词' : '母词';
    readerTitle.textContent = state.mode === 'favorites'
      ? '收藏夹'
      : `${item.root_no} · ${item.root}`;
    readerSub.textContent = state.mode === 'favorites'
      ? `${item.root_no} ${item.root} · ${item.root_meaning}`
      : `${item.root_meaning} · ${typeLabel}`;

    cardMeta.innerHTML = `
      <span class="root-chip">${escapeHtml(item.root_no)} · ${escapeHtml(item.root)}</span>
      <span>${escapeHtml(typeLabel)} · ${escapeHtml(item.id)}</span>`;

    renderWordParts(item);
    meaningEl.textContent = item.word_meaning || item.decomposition || '';

    exampleBox.style.display = '';
    if (item.example_en) {
      exampleEn.textContent = item.example_en;
      exampleZh.textContent = item.example_zh || '';
    } else {
      exampleEn.textContent = '暂无现成例句';
      exampleZh.textContent = '可先听单词发音，或回到学习模式查看词素拆解。';
    }

    if (item.card_type === '母词' && item.derivatives?.length) {
      derivativeBox.style.display = '';
      derivativeTitle.textContent = '高频派生形式';
      derivativeList.innerHTML = item.derivatives.map(d =>
        `<span class="derivative"><b>${escapeHtml(d.word)}</b> <span>${escapeHtml(d.info)}</span></span>`
      ).join('');
    } else if (item.card_type === '派生词' && item.parent_word) {
      derivativeBox.style.display = '';
      derivativeTitle.textContent = '所属母词';
      derivativeList.innerHTML = `<span class="derivative"><b>${escapeHtml(item.parent_word)}</b> <span>派生卡已独立成页，继续滑动可查看下一张</span></span>`;
    } else {
      derivativeBox.style.display = 'none';
    }

    explodeBtn.innerHTML = `<span class="burst">✦</span><span>爆炸拆解</span>`;
    card.classList.toggle('exploded', state.exploded);
    updateFavButton();

    const total = state.list.length;
    progressBar.style.width = `${((state.index + 1) / total) * 100}%`;
    positionText.textContent = `${state.index + 1} / ${total}`;

    const isLast = state.index === total - 1;
    if (state.mode === 'root' && isLast) {
      const currentNo = Number(item.root_no);
      const next = ROOTS.find(r => Number(r.no) === currentNo + 1);
      nextRootBtn.classList.toggle('show', Boolean(next));
      nextRootBtn.textContent = next ? `进入下一词根 ${next.no} · ${next.root}` : '已是最后一个词根';
      nextRootBtn.dataset.next = next?.no || '';
    } else {
      nextRootBtn.classList.remove('show');
    }
  }

  let holdTimer = null;
  let holdBaselineAngle = 0;

  function clearHoldTimer() {
    if (holdTimer) {
      window.clearTimeout(holdTimer);
      holdTimer = null;
    }
  }

  function resetCardTransform() {
    clearHoldTimer();
    card.style.transition = 'transform .22s cubic-bezier(.2,.8,.2,1), opacity .18s ease-out';
    card.style.transform = 'rotate(0deg)';
    card.style.opacity = '1';
    window.setTimeout(() => {
      card.style.transition = '';
    }, 230);
  }

  function startHoldTimer() {
    clearHoldTimer();
    holdBaselineAngle = swipeAngle;
    holdTimer = window.setTimeout(() => {
      holdTimer = null;
      if (!swipeTracking && !state.animating && Math.abs(swipeAngle - holdBaselineAngle) <= 0.5) {
        resetCardTransform();
      }
    }, 2000);
  }

  function cancelHoldIfMoved() {
    if (holdTimer && Math.abs(swipeAngle - holdBaselineAngle) > 0.5) {
      clearHoldTimer();
    }
  }

  function resumeHoldTimer() {
    if (!holdTimer && !swipeTracking && !state.animating && Math.abs(swipeAngle) >= 3) {
      startHoldTimer();
    }
  }

  function go(delta, fromAngle = 0) {
    if (state.animating) {
      resetCardTransform();
      return;
    }
    const nextIndex = state.index + delta;
    if (nextIndex < 0 || nextIndex >= state.list.length) {
      resetCardTransform();
      return;
    }

    clearHoldTimer();
    state.animating = true;
    updatePivot();

    const releaseAngle = Math.max(3, Math.min(10, Math.abs(fromAngle)));
    const targetAngle = delta > 0 ? -releaseAngle : releaseAngle;
    card.style.transition = 'opacity 300ms ease-out';
    card.style.opacity = '0';
    card.style.transform = `rotate(${targetAngle}deg)`;

    window.setTimeout(() => {
      const skeleton = showSkeleton(true);
      card.style.visibility = 'hidden';
      card.style.opacity = '1';
      card.style.transform = 'rotate(0deg)';
      card.style.transition = 'none';

      state.index = nextIndex;
      renderCard(delta > 0 ? 'left' : 'right');

      window.setTimeout(() => {
        skeleton?.classList.add('skeleton-leave');
        window.setTimeout(() => {
          skeleton?.remove();
          state.animating = false;
        }, 300);
      }, 0);
    }, 300);
  }

  let swipeStartX = 0;
  let swipeStartY = 0;
  let swipeTracking = false;
  let swipeLocked = false;
  let swipeDirection = 0;
  let swipeAngle = 0;
  let swipePointerId = null;

  function swipeAngleForDx(dx) {
    const maxAngle = 18;
    return Math.max(-maxAngle, Math.min(maxAngle, dx / 18));
  }

  function applySwipeAngle(angle) {
    const previousAngle = swipeAngle;
    swipeAngle = angle;
    const absAngle = Math.abs(angle);
    cancelHoldIfMoved();
    const fadeProgress = Math.max(0, Math.min(1, (absAngle - 3) / 7));
    const opacity = 1 - fadeProgress * 0.7;
    card.style.transition = 'none';
    card.style.transform = `rotate(${angle}deg)`;
    card.style.opacity = String(opacity);
    return previousAngle;
  }

  function beginSwipe(event) {
    if (!readerView.classList.contains('active') || state.readerTab !== 'card') return false;
    if (state.animating) {
      resetCardTransform();
      return false;
    }
    clearHoldTimer();
    card.style.transition = 'none';
    const touch = event.changedTouches?.[0] || event;
    swipeStartX = touch.clientX;
    swipeStartY = touch.clientY;
    swipeTracking = true;
    swipeLocked = false;
    swipeDirection = 0;
    swipeAngle = 0;
    holdBaselineAngle = 0;
    swipePointerId = touch.identifier ?? event.pointerId ?? null;
    card.style.transition = 'none';
    return true;
  }

  function moveSwipe(event) {
    if (!swipeTracking) return;
    const touch = event.changedTouches
      ? Array.from(event.changedTouches).find(item => item.identifier === swipePointerId) || event.changedTouches[0]
      : event;
    const dx = touch.clientX - swipeStartX;
    const dy = touch.clientY - swipeStartY;

    if (!swipeLocked) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.15) {
        swipeTracking = false;
        return;
      }
      swipeLocked = true;
      swipeDirection = dx < 0 ? 1 : -1;
      updatePivot();
    }

    if (event.cancelable) event.preventDefault();
    const nextAngle = swipeAngleForDx(dx);
    applySwipeAngle(nextAngle);
    resumeHoldTimer();
  }

  function endSwipe(event) {
    if (!swipeTracking) return;
    const touch = event.changedTouches
      ? Array.from(event.changedTouches).find(item => item.identifier === swipePointerId) || event.changedTouches[0]
      : event;
    const dx = touch.clientX - swipeStartX;
    const dy = touch.clientY - swipeStartY;
    swipeTracking = false;
    swipePointerId = null;

    if (!swipeLocked || Math.abs(dx) < Math.abs(dy) * 1.15) {
      if (Math.abs(swipeAngle) >= 3) startHoldTimer();
      else resetCardTransform();
      return;
    }

    const angle = swipeAngleForDx(dx);
    if (Math.abs(angle) >= 3) {
      go(dx < 0 ? 1 : -1, angle);
    } else {
      resetCardTransform();
    }
  }

  function handleSwipeCancel() {
    swipeTracking = false;
    swipeLocked = false;
    swipePointerId = null;
    if (Math.abs(swipeAngle) >= 3) startHoldTimer();
    else resetCardTransform();
  }

  cardStage.addEventListener('touchstart', beginSwipe, { passive: true });
  cardStage.addEventListener('touchmove', moveSwipe, { passive: false });
  cardStage.addEventListener('touchend', endSwipe, { passive: true });
  cardStage.addEventListener('touchcancel', handleSwipeCancel, { passive: true });

  cardStage.addEventListener('pointerdown', event => {
    if (event.pointerType === 'touch') return;
    beginSwipe(event);
  });
  cardStage.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch' || !swipeTracking) return;
    moveSwipe(event);
  });
  cardStage.addEventListener('pointerup', event => {
    if (event.pointerType === 'touch' || !swipeTracking) return;
    endSwipe(event);
  });
  cardStage.addEventListener('pointercancel', handleSwipeCancel);

  function toggleExplode() {
    state.exploded = !state.exploded;
    card.classList.toggle('exploded', state.exploded);
    explodeBtn.innerHTML = `<span class="burst">✦</span><span>${state.exploded ? '合并单词' : '爆炸拆解'}</span>`;
  }

  function toggleFavorite() {
    const item = state.list[state.index];
    if (!item) return;
    if (FAV.has(item.id)) {
      FAV.delete(item.id);
      showToast('已取消收藏');
    } else {
      FAV.add(item.id);
      showToast('已加入收藏');
    }
    saveFavorites();
    updateFavButton();

    if (state.mode === 'favorites') {
      setTimeout(() => {
        state.list = getCurrentList();
        if (!state.list.length) {
          renderEmptyFavorites();
        } else {
          state.index = Math.min(state.index, state.list.length - 1);
          renderCard();
        }
      }, 120);
    }
  }

  function shuffle(array) {
    const copy = [...array];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function cleanMeaning(text) {
    return String(text || '')
      .split('→').pop()
      .replace(/^[；;，,\s]+/, '')
      .trim();
  }

  function buildQuizQuestions(rootNo) {
    const root = ROOT_MAP.get(rootNo);
    if (!root) return [];

    const cards = root.cards.filter(card => card.word && card.word_meaning);
    const picked = shuffle(cards).slice(0, QUIZ_SIZE);
    const pool = ALL_CARDS.filter(card => card.root_no !== rootNo && card.word_meaning);

    return picked.map((item, questionIndex) => {
      const isWordToMeaning = questionIndex % 2 === 0;
      const correctMeaning = cleanMeaning(item.word_meaning);

      if (isWordToMeaning) {
        const answer = correctMeaning;
        const distractors = shuffle(pool)
          .map(card => cleanMeaning(card.word_meaning))
          .filter(meaning => meaning && meaning !== answer)
          .slice(0, 3);

        return {
          type: '看词选义',
          prompt: item.word,
          promptLang: 'en',
          answer,
          options: shuffle([answer, ...distractors]),
          explanation: `${item.word}：${item.word_meaning}`,
          cardId: item.id
        };
      }

      const answer = item.word;
      const distractors = shuffle(pool)
        .map(card => card.word)
        .filter(word => word && word !== answer)
        .slice(0, 3);

      return {
        type: '看义选词',
        prompt: correctMeaning,
        promptLang: 'zh',
        answer,
        options: shuffle([answer, ...distractors]),
        explanation: `${item.word}：${item.word_meaning}`,
        cardId: item.id
      };
    });
  }

  function startQuiz(rootNo) {
    quizState.rootNo = rootNo;
    quizState.questions = buildQuizQuestions(rootNo);
    quizState.index = 0;
    quizState.selected = null;
    quizState.correctCount = 0;
    quizState.answered = false;

    if (!quizState.questions.length) {
      showToast('该词根暂无可用于测试的题目');
      return;
    }

    quizResult.hidden = true;
    quizCardVisible(true);
    showView('quiz');
    renderQuizQuestion();
  }

  function quizCardVisible(visible) {
    document.querySelector('.quiz-card').style.display = visible ? '' : 'none';
  }

  function renderQuizQuestion() {
    const q = quizState.questions[quizState.index];
    quizState.selected = null;
    quizState.answered = false;

    quizTitle.textContent = `${quizState.rootNo} · ${ROOT_MAP.get(quizState.rootNo)?.root || ''}`;
    quizSub.textContent = ROOT_MAP.get(quizState.rootNo)?.meaning || '';
    quizProgressText.textContent = `${quizState.index + 1} / ${quizState.questions.length}`;
    quizProgressBar.style.width = `${((quizState.index + 1) / quizState.questions.length) * 100}%`;
    quizType.textContent = q.type;
    quizQuestion.textContent = q.prompt;
    quizQuestion.classList.toggle('english-prompt', q.promptLang === 'en');
    quizFeedback.hidden = true;
    quizNextBtn.hidden = true;

    quizOptions.innerHTML = q.options.map((option, index) => `
      <button class="quiz-option" type="button" data-index="${index}">
        <span class="option-key">${String.fromCharCode(65 + index)}</span>
        <span>${escapeHtml(option)}</span>
      </button>
    `).join('');
  }

  function answerQuiz(optionIndex) {
    if (quizState.answered) return;

    const q = quizState.questions[quizState.index];
    const selected = q.options[optionIndex];
    const correct = selected === q.answer;

    quizState.answered = true;
    quizState.selected = optionIndex;
    if (correct) quizState.correctCount += 1;

    const buttons = [...quizOptions.querySelectorAll('.quiz-option')];
    buttons.forEach((button, index) => {
      button.disabled = true;
      if (q.options[index] === q.answer) button.classList.add('correct');
      if (index === optionIndex && !correct) button.classList.add('wrong');
    });

    quizFeedback.hidden = false;
    quizFeedback.innerHTML = `
      <b>${correct ? '回答正确' : '回答错误'}</b><br>
      ${escapeHtml(q.explanation)}
    `;
    quizNextBtn.hidden = false;
    quizNextBtn.textContent = quizState.index === quizState.questions.length - 1 ? '查看结果' : '下一题';
  }

  function nextQuizQuestion() {
    if (quizState.index < quizState.questions.length - 1) {
      quizState.index += 1;
      renderQuizQuestion();
    } else {
      renderQuizResult();
    }
  }

  function renderQuizResult() {
    quizCardVisible(false);
    quizResult.hidden = false;
    const total = quizState.questions.length;
    const score = quizState.correctCount;
    resultScore.textContent = `${score} / ${total}`;

    if (score === total) {
      resultTitle.textContent = '全对，词根方向已经建立';
      resultDesc.textContent = '可以继续进入下一个词根，或回到学习模式复习词素拆解。';
    } else if (score >= total * 0.7) {
      resultTitle.textContent = '基础稳定，错题值得回看';
      resultDesc.textContent = '建议回到学习模式，重点看答错单词的前缀、词根和后缀。';
    } else {
      resultTitle.textContent = '先回到卡片复习';
      resultDesc.textContent = '这组题的方向感还不够，建议先看爆炸拆解和例句，再重新测试。';
    }
  }

  learnModeBtn.addEventListener('click', () => setMode('learn'));
  quizModeBtn.addEventListener('click', () => setMode('quiz'));

  rootGrid.addEventListener('click', e => {
    const tag = e.target.closest('[data-root]');
    if (!tag) return;

    if (quizState.mode === 'quiz') {
      startQuiz(tag.dataset.root);
    } else {
      openRoot(tag.dataset.root);
    }
  });
  $('#favEntry').addEventListener('click', openFavorites);
  $('#homeBtn').addEventListener('click', () => {
    saveRootImagery();
    showView('home');
  });
  overviewModeBtn.addEventListener('click', () => {
    saveRootImagery();
    setReaderTab('overview');
  });
  cardModeBtn.addEventListener('click', () => {
    saveRootImagery();
    setReaderTab('card');
  });
  uploadImageBtn.addEventListener('click', () => rootImageInput.click());
  rootImageInput.addEventListener('change', async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !state.rootNo) return;

    if (!file.type.startsWith('image/')) {
      showToast('请选择图片文件');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('图片超过 5 MB，请先压缩');
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result;
      ROOT_IMAGES[state.rootNo] = dataUrl;
      saveRootImages();
      renderOverview();
      imageryStatus.textContent = '正在上传图片到 Google Drive…';
      imageryStatus.classList.remove('saved');

      try {
        const result = await postSheetAction('uploadImage', {
          root_no: state.rootNo,
          root: SHEET_ROOT_META[state.rootNo]?.root || '',
          data_url: dataUrl
        });
        ROOT_IMAGES[state.rootNo] = result.image_url;
        saveRootImages();
        SHEET_ROOT_META[state.rootNo] = {
          ...(SHEET_ROOT_META[state.rootNo] || {}),
          no: state.rootNo,
          image_url: result.image_url,
          image_file_id: result.image_file_id,
          image_status: 'ready'
        };
        renderOverview();
        imageryStatus.textContent = '图片已上传并写入 Google Sheets';
        imageryStatus.classList.add('saved');
        showToast('图片已上传');
      } catch (error) {
        imageryStatus.textContent = '图片已暂存本机；云端上传失败，可重新选择图片';
        imageryStatus.classList.remove('saved');
        console.warn('图片上传失败：', error);
      }
    };
    reader.readAsDataURL(file);
  });
  rootImagery.addEventListener('input', () => {
    imageryStatus.textContent = '正在编辑，离开本页时自动保存';
    imageryStatus.classList.remove('saved');
  });
  rootImagery.addEventListener('blur', () => saveRootImagery());
  overviewList.addEventListener('click', event => {
    const button = event.target.closest('[data-open-index]');
    if (!button) return;
    saveRootImagery();
    state.index = Number(button.dataset.openIndex);
    state.exploded = false;
    setReaderTab('card');
  });
  $('#quizHomeBtn').addEventListener('click', () => showView('home'));
  $('#quizBackBtn').addEventListener('click', () => showView('home'));
  $('#quizRetryBtn').addEventListener('click', () => startQuiz(quizState.rootNo));
  quizOptions.addEventListener('click', e => {
    const option = e.target.closest('.quiz-option');
    if (option) answerQuiz(Number(option.dataset.index));
  });
  quizNextBtn.addEventListener('click', nextQuizQuestion);
  explodeBtn.addEventListener('click', toggleExplode);
  wordStageEl.addEventListener('click', toggleExplode);
  wordStageEl.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      toggleExplode();
    }
  });
  speakWordBtn.addEventListener('click', event => {
    event.stopPropagation();
    const item = state.list[state.index];
    if (item?.word) speakText(item.word, speakWordBtn, 0.75);
  });
  speakExampleBtn.addEventListener('click', () => {
    const item = state.list[state.index];
    if (item?.example_en) {
      speakText(item.example_en, speakExampleBtn, 0.75);
    } else {
      showToast('当前卡片暂无例句');
    }
  });
  audioPlayBtn.addEventListener('click', toggleAudioPlayback);
  audioSettingsBtn.addEventListener('click', () => {
    audioSettingsPanel.hidden = !audioSettingsPanel.hidden;
  });
  audioSettingsClose.addEventListener('click', () => {
    audioSettingsPanel.hidden = true;
  });
  audioLoopMode.addEventListener('change', () => {
    audioSettings.loopMode = audioLoopMode.value;
    saveAudioSettings();
  });
  audioOrderMode.addEventListener('change', () => {
    audioSettings.orderMode = audioOrderMode.value;
    saveAudioSettings();
  });
  audioRepeatCount.addEventListener('change', () => {
    audioSettings.repeatCount = Number(audioRepeatCount.value);
    saveAudioSettings();
  });
  audioPlayer.addEventListener('play', () => setAudioPlayingUI(true));
  audioPlayer.addEventListener('pause', () => {
    if (!audioPlayer.ended && !audioPlayer.seeking) setAudioPlayingUI(false);
  });
  audioPlayer.addEventListener('ended', handleAudioEnded);
  audioPlayer.addEventListener('error', event => {
    // playAudioItem 已负责捕获播放错误，这里避免重复弹错和重复停止。
    if (audioPlayer.src && !audioLoadToken) {
      console.warn('audio element error:', audioPlayer.error, event);
    }
  });
  syncAudioSettingsUI();
  favBtn.addEventListener('click', toggleFavorite);
  nextRootBtn.addEventListener('click', () => {
    const no = nextRootBtn.dataset.next;
    if (no) openRoot(no);
  });

  window.addEventListener('pagehide', () => saveRootImagery());

  document.addEventListener('keydown', e => {
    if (!readerView.classList.contains('active') || state.readerTab !== 'card') return;
    if (e.key === 'ArrowLeft') go(-1);
    if (e.key === 'ArrowRight') go(1);
    if (e.key.toLowerCase() === 'e') toggleExplode();
    if (e.key.toLowerCase() === 'f') toggleFavorite();
  });

  if ('speechSynthesis' in window) {
    window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopSpeaking();
      pauseAudioPlayback();
    }
  });

  window.addEventListener('resize', updatePivot);
  window.addEventListener('orientationchange', () => setTimeout(updatePivot, 250));
  setMode('learn');
  renderHome();
  loadSheetData();
})();
