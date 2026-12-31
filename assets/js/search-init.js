// 검색 인덱스는 Hugo 빌드 뒤에 Pagefind가 만든다(`npm run build:pages`). `hugo server`에서는 동작하지 않는다.
(() => {
  const searchEl = document.querySelector('#search');
  const heroTitleEl = document.querySelector('[data-search-hero-title]');
  const showFailure = () => {
    heroTitleEl.textContent = '검색하지 못했습니다. 새로고침해주세요.';
  };
  if (!window.PagefindUI) {
    showFailure();
    return;
  }

  const emptyEl = document.querySelector('[data-search-empty]');
  const defaultHeroTitle = heroTitleEl.textContent.trim();
  const punctuation = /[\s\u2060"'“”‘’….,:;!?()[\]\-]/;

  const escapeHTML = (value) => {
    const div = document.createElement('div');
    div.textContent = value;
    return div.innerHTML;
  };

  // 문장 부호와 공백을 빼고 견준다
  const normalize = (value) => value.split('').filter((char) => !punctuation.test(char)).join('').toLowerCase();

  // 발췌문 앞이 text와 똑같이 시작하면 그만큼 걷어내고, 아니면 null. wholeSentence면 그 뒤에서 문장이 끝나야 한다
  const stripPrefix = (html, text, wholeSentence) => {
    const template = document.createElement('template');
    template.innerHTML = html;
    const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT);
    const cuts = [];
    let matchEnd;
    let rest = normalize(text);

    while (rest && walker.nextNode()) {
      const node = walker.currentNode;
      let index = 0;

      for (; index < node.data.length; index += 1) {
        const char = node.data[index];
        if (punctuation.test(char)) continue;
        if (!rest) break;
        if (char.toLowerCase() !== rest[0]) return null;
        rest = rest.slice(1);
        if (!rest) matchEnd = [node, index + 1];
      }
      cuts.push([node, index]);
    }
    if (rest) return null;
    if (wholeSentence) {
      const [last, end] = matchEnd;
      const range = document.createRange();
      range.setStart(last, end);
      range.setEnd(template.content, template.content.childNodes.length);
      if (!/^["'”’)\]]*([.…!?]|$)/.test(range.toString())) return null;
    }

    cuts.forEach(([node, index]) => { node.data = node.data.slice(index); });
    template.content.querySelectorAll('mark').forEach((mark) => {
      if (!mark.textContent.trim()) mark.remove();
    });
    return template.innerHTML;
  };

  // 제목도 색인 본문에 있으므로, 발췌문 앞에 반복되는 제목은 걷어낸다.
  // 발췌문은 제목 중간 낱말부터 시작하기도 한다. 이때는 본문을 잘못 지우지 않도록 4글자 이상이 문장으로 끝날 때만 걷어낸다
  const stripLeadingTitle = (html, title) => {
    const words = title.split(/\s+/);
    for (let i = 0; i < words.length; i += 1) {
      const text = words.slice(i).join(' ');
      if (i && normalize(text).length < 4) break;
      const stripped = stripPrefix(html, text, i > 0);
      if (stripped !== null) return stripped;
    }
    return html;
  };

  // 제목을 되풀이할 뿐인 발췌문
  const repeatsTitle = (html, title) => {
    const template = document.createElement('template');
    template.innerHTML = html;
    const excerpt = normalize(template.content.textContent);
    const normalizedTitle = normalize(title);
    return !excerpt || excerpt === normalizedTitle
      || (excerpt.length <= 14 && normalizedTitle.includes(excerpt));
  };

  const processResult = (result) => {
    const { title = '', category, date } = result.meta;
    const excerpt = stripLeadingTitle(result.excerpt, title);
    const meta = [category, date].filter(Boolean).map(escapeHTML).join(' &middot; ');

    result.excerpt = (repeatsTitle(excerpt, title) ? '' : `<div class="excerpt-text">${excerpt}</div>`)
      + (meta && `<div class="pagefind-ui__result-meta">${meta}</div>`);
    return result;
  };

  // Pagefind는 입력이 멎고 0.3초 뒤에 찾기 시작한다. 그전까지 화면에 있는 것은 이전 검색어의 결과다.
  let searchedQuery = '';
  const processTerm = (term) => {
    searchedQuery = term.trim();
    saveQuery(searchedQuery);
    return term;
  };

  // 글을 보고 돌아오거나 새로고침해도 결과가 남도록 검색어를 주소(?q=)에 둔다
  const savedQuery = () => new URLSearchParams(location.search).get('q') ?? '';
  const saveQuery = (query) => {
    if (query === savedQuery()) return;
    history.replaceState(history.state, '', query ? `?${new URLSearchParams({ q: query })}` : location.pathname);
  };

  const pagefind = new window.PagefindUI({
    element: searchEl,
    showImages: false,
    showEmptyFilters: false,
    showSubResults: false,
    processResult,
    processTerm,
    resetStyles: false,
    excerptLength: 45,
    translations: {
      placeholder: '검색어를 입력하세요',
      clear_search: '지우기',
      load_more: '더 보기',
      search_label: '사이트 검색',
      // 이 문구는 화면에 보이지 않고, 아래 update()가 결과 수로 읽는다. 찾는 중에는 비워 둔다
      many_results: '[COUNT]',
      one_result: '[COUNT]',
      zero_results: '0',
      searching: ''
    }
  });

  // 찾는 동안에만 점 세 개를 보이고, 화면 낭독기에는 '검색 중'을 알린다
  const drawer = searchEl.querySelector('.pagefind-ui__drawer');
  const progress = document.createElement('div');
  progress.className = 'search-progress';
  progress.setAttribute('role', 'status');
  progress.innerHTML = '<span class="search-progress__dots" aria-hidden="true" hidden><i></i><i></i><i></i></span><span class="sr-only"></span>';
  drawer.before(progress);
  const [dots, announcement] = progress.children;

  // 검색창 밑끝과 화면 맨 밑 사이의 가운데보다 조금 위에 둔다(시각 보정). 휴대전화에서 자판이 올라오면 남은 화면을 기준으로 한다
  const centerDots = () => {
    if (progress.nextSibling !== drawer) {
      dots.style.removeProperty('--search-dots-top');
      return;
    }
    const boxBottom = progress.getBoundingClientRect().top + window.scrollY;
    const screenBottom = window.visualViewport?.height ?? window.innerHeight;
    dots.style.setProperty('--search-dots-top', `${Math.max(6, (screenBottom - boxBottom - 7) * 0.45)}px`);
  };
  (window.visualViewport ?? window).addEventListener('resize', centerDots);

  // `더 보기`로 더 불러올 때는 그 단추 자리에, 그 밖에는 검색창 바로 아래에 둔다
  const showProgress = (active, loadingMore = false) => {
    const button = searchEl.querySelector('.pagefind-ui__button');
    const resultsArea = searchEl.querySelector('.pagefind-ui__results-area');
    if (loadingMore && button) {
      if (button.previousSibling !== progress) button.before(progress);
    } else if (loadingMore && resultsArea) {
      if (resultsArea.lastChild !== progress) resultsArea.append(progress);
    } else if (drawer.previousSibling !== progress) {
      drawer.before(progress);
    }
    dots.hidden = !active;
    centerDots();
    const label = active ? '검색 중' : '';
    if (announcement.textContent !== label) announcement.textContent = label;
  };

  const showEmpty = (empty) => {
    const text = empty ? '결과가 없으니 너무 허전해서 견딜 수 없을 만큼 싸늘합니다....' : '';
    if (emptyEl.textContent !== text) emptyEl.textContent = text;
  };

  // Pagefind는 한국어를 느슨하게 찾으므로, 검색어의 어느 낱말과도 4글자(짧으면 전체) 이상 겹치지 않는 결과는 숨긴다.
  // Pagefind처럼 문장 부호는 빼고 견준다
  const stripPunctuation = (value) => value.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, '');
  const isRelevant = (query, resultText) => {
    const text = stripPunctuation(resultText);
    const words = stripPunctuation(query).split(/\s+/).filter((word) => word.length > 1);
    return !words.length || words.some((word) => {
      const length = Math.min(word.length, 4);
      for (let i = 0; i <= word.length - length; i += 1) {
        if (text.includes(word.slice(i, i + length))) return true;
      }
      return false;
    });
  };

  // 제목에 건수를 보여 준 검색어
  let countedQuery = null;

  // 파일을 받지 못하면 Pagefind는 알리지 않고 계속 찾는 중으로 남는다. 늦게라도 결과가 오면 건수로 바뀐다
  let failureTimer = null;
  let waitingQuery = null;
  let failed = false;
  const waitFor = (query) => {
    if (query === waitingQuery) return;
    clearTimeout(failureTimer);
    waitingQuery = query;
    failed = false;
    if (query === null) return;
    failureTimer = setTimeout(() => {
      failed = true;
      showFailure();
      showProgress(false);
    }, 10000);
  };

  const update = () => {
    const query = searchEl.querySelector('.pagefind-ui__search-input').value.trim();
    const results = Array.from(searchEl.querySelectorAll('.pagefind-ui__result'));

    results.forEach((result) => {
      const text = ['.pagefind-ui__result-title', '.excerpt-text']
        .map((selector) => result.querySelector(selector)?.textContent ?? '')
        .join(' ');
      result.hidden = !isRelevant(query, text);
    });

    // 관련도순이라 앞의 결과가 모두 숨겨졌으면 나머지도 볼 것이 없다
    const message = searchEl.querySelector('.pagefind-ui__message')?.textContent.trim() ?? '';
    const total = Number(message.replace(/\D/g, ''));
    const hidden = results.filter((result) => result.hidden).length;
    const count = hidden === results.length ? 0 : total - hidden;
    const moreButton = searchEl.querySelector('.pagefind-ui__button');
    if (moreButton) moreButton.hidden = !count;

    // 결과가 다 그려지기 전에는 건수를 알 수 없다. `더 보기`로 더 불러오는 동안에는 앞서 보여 준 건수를 둔다
    const isLoading = searchedQuery !== query || !message || searchEl.querySelector('.pagefind-ui__loading');
    if (query && isLoading) {
      waitFor(query);
      showProgress(!failed, countedQuery === query);
      if (countedQuery !== query) showEmpty(false);
      if (countedQuery !== query && !failed) {
        countedQuery = null;
        heroTitleEl.textContent = `'${query}' 검색 중`;
      }
      return;
    }

    waitFor(null);
    showProgress(false);
    if (!query) saveQuery('');
    countedQuery = query;
    heroTitleEl.textContent = query ? `'${query}' ${count.toLocaleString('ko-KR')}건` : defaultHeroTitle;
    showEmpty(query && !count);
  };

  new MutationObserver(update).observe(searchEl, { childList: true, characterData: true, subtree: true });
  searchEl.addEventListener('input', update);
  if (savedQuery()) pagefind.triggerSearch(savedQuery());
})();
