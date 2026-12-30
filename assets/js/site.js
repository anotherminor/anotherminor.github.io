(() => {
  // 24시간이 안 된 글은 날짜 대신 지난 시간을 보여 준다
  document.querySelectorAll('time[data-relative-time]').forEach((time) => {
    const minutes = Math.floor((Date.now() - new Date(time.dateTime)) / 60000);
    if (minutes < 0 || minutes >= 24 * 60) return;

    const hours = Math.floor(minutes / 60);
    time.textContent = hours ? `${hours}시간 ${minutes % 60}분 전` : `${minutes}분 전`;
  });

  // 임베드가 postMessage로 알려 주는 크기에 iframe을 맞춘다
  const threadsSize = (data) => typeof data === 'number' && { height: data };
  const embedSizes = {
    'https://www.threads.com': threadsSize,
    'https://www.threads.net': threadsSize,
    'https://www.instagram.com': (data) => data?.type === 'MEASURE' && data.details,
    'https://platform.twitter.com': (data) => {
      const embed = data?.['twttr.embed'];
      return embed?.method === 'twttr.private.resize' && embed.params?.[0];
    }
  };

  const parseMessage = (data) => {
    if (typeof data !== 'string') return data;
    try {
      return JSON.parse(data);
    } catch {
      return null;
    }
  };

  const isMissingTweet = (origin, message) => origin === 'https://platform.twitter.com'
    && message?.['twttr.embed']?.method === 'twttr.private.no_results';

  window.addEventListener('message', ({ origin, source, data }) => {
    const message = parseMessage(data);
    const size = embedSizes[origin]?.(message);
    const isMissing = isMissingTweet(origin, message);
    if (!isMissing && !(size?.height > 0)) return;

    const frame = Array.from(document.querySelectorAll('.social-embed iframe'))
      .find((iframe) => iframe.contentWindow === source);
    if (!frame) return;

    // 지워졌거나 불러오지 못한 트윗은 빈 상자를 치우고 아래의 원본 링크만 남긴다
    if (isMissing) {
      frame.remove();
      return;
    }

    frame.style.height = `${size.height}px`;
    frame.style.maxHeight = '';
    if (size.width > 0) frame.style.width = `${size.width}px`;
    if (frame.closest('.social-embed--threads')) frame.parentElement.dataset.threadsReady = 'true';
  });

  // 트윗은 밝은 화면이 기본이라 다크 모드일 때만 주소를 바꾼다.
  // 있던 iframe의 주소를 바꾸면 방문 기록이 쌓여 뒤로 가기가 막히므로 새 iframe으로 바꿔 끼운다
  const darkMode = window.matchMedia('(prefers-color-scheme: dark)');
  const applyTwitterTheme = () => {
    document.querySelectorAll('.social-embed--twitter iframe').forEach((frame) => {
      const url = new URL(frame.src);
      const replacement = frame.cloneNode();
      url.searchParams.set('theme', darkMode.matches ? 'dark' : 'light');
      replacement.src = url;
      frame.replaceWith(replacement);
    });
  };
  if (darkMode.matches) applyTwitterTheme();
  darkMode.addEventListener('change', applyTwitterTheme);

  // 태그·검색 화면의 요약을 누르면 글로 들어간다. 글자를 선택한 것이면 그대로 둔다
  document.addEventListener('click', (event) => {
    const card = event.target.closest('.entry-summary__snippet, .excerpt-text')
      ?.closest('.entry-summary, .pagefind-ui__result');
    if (!card || !window.getSelection().isCollapsed) return;

    const link = card.querySelector('.entry-detail-link')
      ?? card.querySelector('.entry-summary__title a, .pagefind-ui__result-link');
    link.dispatchEvent(new MouseEvent('click', event));
  });

  // iOS Safari는 터치 이벤트를 듣는 곳이 있어야 누르는 동안 :active를 적용한다
  document.addEventListener('touchstart', () => {}, { passive: true });

  // 코드 복사 단추
  document.querySelectorAll('[data-code-copy]').forEach((button) => {
    const block = button.closest('.code-block');
    const status = block.querySelector('[data-code-copy-status]');
    const setState = (copied, message) => {
      button.classList.toggle('is-copied', copied);
      button.setAttribute('aria-label', copied ? '복사 완료' : '코드 복사');
      status.textContent = message;
    };

    // disabled를 쓰면 키보드 초점이 단추에서 사라지므로, 복사 표시가 떠 있는 동안은 누름만 무시한다
    button.addEventListener('click', async () => {
      if (button.classList.contains('is-copied')) return;
      try {
        await navigator.clipboard.writeText(block.querySelector('.code-block__body code').textContent);
        setState(true, '코드를 복사했습니다.');
      } catch {
        setState(false, '코드 복사에 실패했습니다.');
      }
      setTimeout(() => setState(false, ''), 2000);
    });
  });
})();
