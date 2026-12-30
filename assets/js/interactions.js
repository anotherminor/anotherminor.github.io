(() => {
  const $ = (id) => document.getElementById(id);
  const root = document.querySelector('.interactions');
  const { slug, url, key, edge } = root.dataset;
  const syncUrl = `${url}/functions/v1/sync-posts`;
  const likeKey = `liked_${slug}`;
  const likeIdKey = `like_id_${slug}`;
  const viewKey = `viewed_${slug}`;
  const likeButton = $('like-btn');
  const commentForm = $('comment-form');
  const commentList = $('comment-list');
  const deleteDialog = $('del-modal');
  let deletingId = null;

  // 신규 publishable 키(sb_publishable_*)는 JWT가 아니므로 apikey 헤더로만 보내고,
  // 레거시 JWT anon 키(eyJ*)가 설정된 환경에서만 Authorization 헤더를 함께 보낸다.
  const apiHeaders = () => ({
    apikey: key,
    ...(key.startsWith('eyJ') && { Authorization: `Bearer ${key}` }),
    'Content-Type': 'application/json'
  });

  // 응답이 제한 시간 안에 다 오지 않으면 끊는다. AbortSignal.timeout은 Safari 15에 없다.
  const fetchText = async (target, body, seconds) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), seconds * 1000);
    try {
      const res = await fetch(target, {
        headers: apiHeaders(),
        signal: controller.signal,
        ...(body && { method: 'POST', body: JSON.stringify(body) })
      });
      return { res, text: await res.text() };
    } catch (err) {
      if (!controller.signal.aborted) throw err;
      throw new Error('서버 응답이 늦어 결과를 확인하지 못했습니다. 잠시 후 다시 확인해주세요.');
    } finally {
      clearTimeout(timer);
    }
  };

  // body가 있으면 POST로 보낸다. 실패한 이유가 한국어면(서버 안내 문구) 그대로 보여 주고,
  // 브라우저나 Supabase가 준 영어 문구면 fallback을 보여 준다. 원래 이유는 cause에 담아 콘솔에 남긴다.
  // 성공이라고 답했어도 내용이 isValid에 맞지 않으면 실패로 본다.
  const request = async (target, fallback, isValid, body) => {
    let reason;
    try {
      const { res, text } = await fetchText(target, body, 10);
      let payload;
      try {
        payload = text ? JSON.parse(text) : null;
      } catch {
        // JSON이 아니면 undefined로 남긴다
      }
      if (res.ok && isValid(payload)) return payload;
      reason = payload?.message || payload?.error || `HTTP ${res.status}`;
    } catch (err) {
      reason = err.message;
    }
    throw new Error(/[가-힣]/.test(reason) ? reason : fallback, { cause: reason });
  };
  const rest = (path, fallback, isValid, body) => request(`${url}/rest/v1/${path}`, fallback, isValid, body);

  // 미리보기도 실제 DB에 연결되므로, 실제 블로그 주소가 아니면 조회수를 올리지 않고 읽기만 한다
  const isPreview = location.hostname !== 'minorupdates.com';

  // 방금 배포된 새 글이라 배포 동기화보다 방문이 먼저 도착한 경우, 실시간 검증·등록 후 한 번 재시도한다.
  // 등록이 진행 중이면 새로 부르지 않고 함께 기다린다.
  let syncing = null;
  const syncSlug = () => {
    syncing ??= fetchText(syncUrl, { slug }, 15)
      .then(({ res }) => res.ok)
      .catch(() => false)
      .finally(() => { syncing = null; });
    return syncing;
  };
  const withSlugSync = async (operation) => {
    try {
      return await operation();
    } catch (err) {
      const isUnregistered = String(err.cause || '').includes('unpublished or unknown post slug');
      if (!isPreview && isUnregistered && await syncSlug()) return operation();
      throw err;
    }
  };

  // 처리하는 동안 다시 눌러도 무시하고, 실패하면 이유를 알린다.
  // disabled를 쓰면 키보드 초점이 단추에서 사라지므로 aria-disabled로 표시한다.
  const withPending = async (button, action) => {
    if (button.getAttribute('aria-disabled') === 'true') return;
    button.setAttribute('aria-disabled', 'true');
    button.setAttribute('aria-busy', 'true');
    try {
      await action();
    } catch (err) {
      console.error(err);
      alert(err.message);
    } finally {
      button.removeAttribute('aria-disabled');
      button.setAttribute('aria-busy', 'false');
    }
  };

  // 저장소를 막아 둔 브라우저에서는 오류가 나므로, 이 화면이 열려 있는 동안만 기억한다
  let likedWithoutStorage = false;
  const isLiked = () => {
    try {
      return Boolean(localStorage.getItem(likeKey)) || likedWithoutStorage;
    } catch {
      return likedWithoutStorage;
    }
  };
  const saveLiked = (liked) => {
    try {
      if (liked) localStorage.setItem(likeKey, '1');
      else localStorage.removeItem(likeKey);
      likedWithoutStorage = false;
    } catch {
      likedWithoutStorage = liked;
    }
  };
  // 좋아요를 누른 브라우저를 서버가 알아보는 번호. 글마다 따로 만들어 어떤 글들을 봤는지 이어지지 않는다.
  // 요청을 보내기 전에 저장하므로, 응답을 못 받아 다시 눌러도 두 번 세지 않는다.
  let likeIdWithoutStorage = null;
  const getLikeId = () => {
    try {
      const saved = localStorage.getItem(likeIdKey);
      if (saved) return saved;
      const created = likeIdWithoutStorage ?? crypto.randomUUID();
      localStorage.setItem(likeIdKey, created);
      return created;
    } catch {
      likeIdWithoutStorage ??= crypto.randomUUID();
      return likeIdWithoutStorage;
    }
  };
  const showLiked = () => {
    const liked = isLiked();
    likeButton.classList.toggle('liked', liked);
    likeButton.setAttribute('aria-pressed', liked);
  };

  const hasSessionView = () => {
    try {
      return Boolean(sessionStorage.getItem(viewKey));
    } catch {
      return false;
    }
  };
  const markSessionView = () => {
    try {
      sessionStorage.setItem(viewKey, '1');
    } catch {
      // sessionStorage 차단 환경에서는 서버 측 중복 방지에 맡긴다
    }
  };

  const showCount = (id, count) => {
    $(id).textContent = Math.max(0, Number(count) || 0).toLocaleString();
  };

  // 따옴표는 바꾸지 않는다. 따옴표가 들어갈 수 있는 값은 HTML 속성에 넣지 않는다(data-id는 uuid라 괜찮다)
  const escapeHTML = (value) => {
    const div = document.createElement('div');
    div.textContent = value ?? '';
    return div.innerHTML;
  };

  // 한 줄 안의 `코드`, **굵게**, _기울임_만 바꾼다. 주소와 코드 안의 기호는 그대로 둔다.
  // _는 띄어쓰기나 여는 괄호·따옴표 뒤에서만 열려, snake_case와 ^_^ 같은 표정은 바뀌지 않는다.
  // 앞 글자를 (?<!)로 살피면 Safari 16.3 이하에서 이 파일 전체가 멈추므로, 함께 찾아 그대로 돌려놓는다.
  const INLINE_MARK = /https?:\/\/\S+|`([^`\n]+)`|\*\*([^\s*]|[^\s*].*?\S)\*\*|(^|[\s("'“‘「『〈《])_([^\s_]|[^\s_].*?\S)_(?![A-Za-z0-9_])/g;
  const renderInline = (html) => html.replace(INLINE_MARK, (match, code, bold, before, italic) => {
    if (code) return `<code>${code}</code>`;
    if (bold) return `<strong>${renderInline(bold)}</strong>`;
    if (italic) return `${before}<em>${renderInline(italic)}</em>`;
    return match;
  });

  // '> '로 시작하는 줄이 이어지면 인용 하나로, '* '나 '- '로 시작하는 줄이 이어지면 목록 하나로 묶는다.
  // 태그를 붙이기 전에 반드시 escapeHTML을 거친다.
  const BLOCK_LINES = /(^&gt; .+(?:\n&gt;(?: .*)?$)*|^[*-] .+(?:\n[*-] .+)*)/m;
  const renderComment = (content) => escapeHTML(content).split(BLOCK_LINES).map((block, index) => {
    if (index % 2 === 0) return renderInline(block.replace(/^\n+|\n+$/g, ''));
    if (block.startsWith('&gt;')) return `<blockquote>${renderInline(block.replace(/^&gt; ?/gm, ''))}</blockquote>`;
    return `<ul>${block.split('\n').map((line) => `<li>${renderInline(line.slice(2))}</li>`).join('')}</ul>`;
  }).join('');

  const formatDate = (iso) => new Date(iso).toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit'
  });

  const PBKDF2_ITERATIONS = 210000;
  const hashPassword = async (salt, password) => {
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: PBKDF2_ITERATIONS },
      keyMaterial,
      256
    );
    const hex = Array.from(new Uint8Array(bits), (byte) => byte.toString(16).padStart(2, '0')).join('');
    return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${hex}`;
  };

  const trackView = async () => {
    try {
      if (isPreview || hasSessionView()) {
        const rows = await rest(`page_views?slug=eq.${encodeURIComponent(slug)}&select=count`, '조회수를 불러오지 못했습니다.', Array.isArray);
        showCount('view-count', rows[0]?.count);
        return;
      }
      const count = await withSlugSync(() =>
        rest('rpc/increment_views', '조회수를 업데이트하지 못했습니다.', Number.isInteger, { page_slug: slug })
      );
      markSessionView();
      showCount('view-count', count);
    } catch (err) {
      console.error('Failed to track view:', err);
    }
  };

  // 늦게 온 응답이 최신 값을 덮지 않도록, 마지막 순번의 결과만 보여 준다. 0이면 아직 불러오지 않은 것이다.
  let likesTurn = 0;
  const loadLikes = async () => {
    likesTurn += 1;
    const turn = likesTurn;
    try {
      const rows = await rest(`page_likes?slug=eq.${encodeURIComponent(slug)}&select=count`, '좋아요 수를 불러오지 못했습니다.', Array.isArray);
      if (turn === likesTurn) showCount('like-count', rows[0]?.count);
    } catch (err) {
      console.error('Failed to load likes:', err);
    }
  };

  likeButton.addEventListener('click', () => withPending(likeButton, async () => {
    // 저장된 기록이 아니라 지금 보이는 하트를 기준으로 누르거나 취소한다
    const liked = likeButton.getAttribute('aria-pressed') === 'true';
    const count = await withSlugSync(() =>
      rest('rpc/toggle_like', '좋아요 처리에 실패했습니다.', Number.isInteger, {
        page_slug: slug, delta: liked ? -1 : 1, like_id: getLikeId()
      })
    );
    likesTurn += 1;
    showCount('like-count', count);
    saveLiked(!liked);
    showLiked();
  }));

  // 다른 탭에서 좋아요를 누르거나 취소했거나, 뒤로 가기로 예전 화면이 되살아났을 때 맞춘다
  const refreshLikes = () => {
    showLiked();
    if (likesTurn) loadLikes();
  };
  window.addEventListener('storage', (event) => {
    if (event.key === likeKey || event.key === null) refreshLikes();
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) refreshLikes();
  });

  const showCommentNotice = (message, action = '') => {
    commentList.innerHTML = `<p class="comment-list__empty">${escapeHTML(message)}${action}</p>`;
  };

  let commentsTurn = 0;
  const loadComments = async () => {
    commentsTurn += 1;
    const turn = commentsTurn;
    try {
      const comments = await rest(
        `comments?slug=eq.${encodeURIComponent(slug)}&select=id,name,content,created_at&order=created_at.asc`,
        '댓글을 불러오지 못했습니다.',
        Array.isArray
      );
      if (turn !== commentsTurn) return;
      $('comment-count').textContent = ` • ${comments.length.toLocaleString()}개`;
      if (!comments.length) {
        showCommentNotice('첫 댓글을 남겨주세요!');
        return;
      }

      commentList.innerHTML = comments.map((comment) => `
        <div class="comment-item">
          <div class="comment-item__meta">
            <span class="comment-item__name">${escapeHTML(comment.name)}</span>
            <span class="comment-item__date">${formatDate(comment.created_at)}</span>
          </div>
          <div class="comment-item__body">${renderComment(comment.content)}</div>
          <button type="button" class="comment-item__del" data-id="${escapeHTML(comment.id)}">삭제</button>
        </div>`).join('');
    } catch (err) {
      console.error('Failed to load comments:', err);
      if (turn !== commentsTurn) return;
      $('comment-count').textContent = '';
      showCommentNotice(err.message, ' <button type="button" class="comment-list__retry">다시 시도</button>');
    }
  };

  commentForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = $('c-name').value.trim();
    const password = $('c-pw').value;
    const content = $('c-body').value.trim();
    if (!name || !password || !content) {
      alert('이름, 비밀번호, 댓글 내용을 모두 입력해주세요.');
      return;
    }

    withPending(commentForm.querySelector('.comment-form__submit'), async () => {
      const password_salt = crypto.randomUUID();
      const password_hash = await hashPassword(password_salt, password);
      await withSlugSync(() =>
        rest('comments', '댓글 등록에 실패했습니다.', (payload) => payload === null, { slug, name, content, password_hash, password_salt })
      );
      // 보내는 동안 이어 쓴 글은 남긴다
      if ($('c-body').value.trim() === content) commentForm.reset();
      await loadComments();
    });
  });

  commentList.addEventListener('click', (event) => {
    const retry = event.target.closest('.comment-list__retry');
    if (retry) {
      loadLikes();
      withPending(retry, loadComments);
      return;
    }
    const button = event.target.closest('.comment-item__del');
    if (!button) return;
    deletingId = button.dataset.id;
    $('del-pw').value = '';
    deleteDialog.showModal();
  });

  // 이미 보낸 삭제 요청은 되돌릴 수 없으므로, 처리하는 동안에는 창을 닫지 않는다
  const isDeleting = () => $('del-confirm').getAttribute('aria-disabled') === 'true';
  $('del-cancel').addEventListener('click', () => {
    if (!isDeleting()) deleteDialog.close();
  });
  deleteDialog.addEventListener('cancel', (event) => {
    if (isDeleting()) event.preventDefault();
  });

  $('del-form').addEventListener('submit', (event) => {
    event.preventDefault();
    withPending($('del-confirm'), async () => {
      const id = deletingId;
      await request(edge, '댓글을 삭제하지 못했습니다.', (payload) => payload?.ok === true, { id, password: $('del-pw').value });
      // Esc를 거듭 누르면 브라우저가 창을 강제로 닫을 수 있다. 그 뒤 연 다른 댓글의 창은 닫지 않는다
      if (deletingId === id) deleteDialog.close();
      await loadComments();
    });
  });

  showLiked();
  trackView();

  // 좋아요 수와 댓글은 글 끝이 가까워지면 불러온다
  new IntersectionObserver(([entry], observer) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    loadLikes();
    loadComments();
  }, { rootMargin: '800px' }).observe(root);
})();
