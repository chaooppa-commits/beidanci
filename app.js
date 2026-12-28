(() => {
  const ALL_CARDS = window.CARDS || window.WORDS || [];
  const ROOT_MAP = new Map();

  ALL_CARDS.forEach(item => {
    if (!ROOT_MAP.has(item.root_no)) {
      ROOT_MAP.set(item.root_no, {
        no: item.root_no,
        root: item.root,
        meaning: item.root_meaning,
        cards: []
      });
    }
    ROOT_MAP.get(item.root_no).cards.push(item);
  });

  const ROOTS = [...ROOT_MAP.values()].sort((a, b) => a.no.localeCompare(b.no));
  const FAV_KEY = 'root-memory-favorites-v2';
  const FAV = new Set(JSON.parse(localStorage.getItem(FAV_KEY) || '[]'));

  const state = {
    view: 'home',
    mode: 'root',
    rootNo: '001',
    index: 0,
    list: [],
    exploded: false,
    animating: false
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
  const toast = $('#toast');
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

  function showToast(text) {
    toast.textContent = text;
    toast.classList.add('show');
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => toast.classList.remove('show'), 1500);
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
    if (name !== 'reader') window.scrollTo({ top: 0 });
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
    return ROOT_MAP.get(state.rootNo)?.cards || [];
  }

  function openRoot(rootNo) {
    state.mode = 'root';
    state.rootNo = rootNo;
    state.index = 0;
    state.exploded = false;
    state.list = getCurrentList();
    showView('reader');
    renderCard();
  }

  function openFavorites() {
    state.mode = 'favorites';
    state.index = 0;
    state.exploded = false;
    state.list = getCurrentList();
    showView('reader');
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

  function showSkeleton() {
    card.style.visibility = 'hidden';
    cardStage.querySelector('.card-skeleton')?.remove();

    const skeleton = document.createElement('div');
    skeleton.className = 'card-skeleton';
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
  }

  function removeSkeleton() {
    cardStage.querySelector('.card-skeleton')?.remove();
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
    card.classList.remove('exploded', 'swing-next', 'swing-prev');
    card.querySelector('.card-scroll')?.scrollTo({ top: 0 });
    removeSkeleton();
    requestAnimationFrame(updatePivot);
    if (direction === 'left') card.classList.add('swing-next');
    if (direction === 'right') card.classList.add('swing-prev');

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

  function go(delta) {
    if (state.animating) return;
    const nextIndex = state.index + delta;
    if (nextIndex < 0 || nextIndex >= state.list.length) return;

    state.animating = true;
    updatePivot();
    showSkeleton();

    setTimeout(() => {
      state.index = nextIndex;
      renderCard(delta > 0 ? 'left' : 'right');
      setTimeout(() => { state.animating = false; }, 480);
    }, 260);
  }

  let swipeStartX = 0;
  let swipeStartY = 0;
  let swipeTracking = false;
  let swipeLocked = false;

  cardStage.addEventListener('touchstart', e => {
    if (!readerView.classList.contains('active') || state.animating) return;
    const touch = e.changedTouches[0];
    swipeStartX = touch.clientX;
    swipeStartY = touch.clientY;
    swipeTracking = true;
    swipeLocked = false;
  }, { passive: true });

  cardStage.addEventListener('touchmove', e => {
    if (!swipeTracking || swipeLocked) return;
    const touch = e.changedTouches[0];
    const dx = touch.clientX - swipeStartX;
    const dy = touch.clientY - swipeStartY;
    if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
    swipeLocked = true;
    e.preventDefault();
  }, { passive: false });

  cardStage.addEventListener('touchend', e => {
    if (!swipeTracking) return;
    const touch = e.changedTouches[0];
    const dx = touch.clientX - swipeStartX;
    const dy = touch.clientY - swipeStartY;
    swipeTracking = false;
    if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
    go(dx < 0 ? 1 : -1);
  }, { passive: true });

  cardStage.addEventListener('touchcancel', () => {
    swipeTracking = false;
    swipeLocked = false;
  }, { passive: true });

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
  $('#homeBtn').addEventListener('click', () => showView('home'));
  $('#quizHomeBtn').addEventListener('click', () => showView('home'));
  $('#quizBackBtn').addEventListener('click', () => showView('home'));
  $('#quizRetryBtn').addEventListener('click', () => startQuiz(quizState.rootNo));
  quizOptions.addEventListener('click', e => {
    const option = e.target.closest('.quiz-option');
    if (option) answerQuiz(Number(option.dataset.index));
  });
  quizNextBtn.addEventListener('click', nextQuizQuestion);
  explodeBtn.addEventListener('click', toggleExplode);
  speakWordBtn.addEventListener('click', () => {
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
  favBtn.addEventListener('click', toggleFavorite);
  nextRootBtn.addEventListener('click', () => {
    const no = nextRootBtn.dataset.next;
    if (no) openRoot(no);
  });

  document.addEventListener('keydown', e => {
    if (!readerView.classList.contains('active')) return;
    if (e.key === 'ArrowLeft') go(-1);
    if (e.key === 'ArrowRight') go(1);
    if (e.key.toLowerCase() === 'e') toggleExplode();
    if (e.key.toLowerCase() === 'f') toggleFavorite();
  });

  if ('speechSynthesis' in window) {
    window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopSpeaking();
  });

  window.addEventListener('resize', updatePivot);
  window.addEventListener('orientationchange', () => setTimeout(updatePivot, 250));
  setMode('learn');
  renderHome();
})();
