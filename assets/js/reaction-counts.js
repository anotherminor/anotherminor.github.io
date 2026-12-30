(() => {
  const { url, key } = document.currentScript.dataset;
  const links = Array.from(document.querySelectorAll('.entry-full__reactions'));
  if (!links.length) return;

  const headers = {
    apikey: key,
    ...(key.startsWith('eyJ') && { Authorization: `Bearer ${key}` })
  };
  const slugs = encodeURIComponent(links.map((link) => `"${link.dataset.slug}"`).join(','));
  const select = async (table, columns) => {
    const res = await fetch(`${url}/rest/v1/${table}?select=${columns}&slug=in.(${slugs})`, { headers });
    if (!res.ok) throw new Error(`${table} ${res.status}`);
    return res.json();
  };

  const load = async () => {
    try {
      const [likes, comments] = await Promise.all([
        select('page_likes', 'slug,count'),
        select('comments', 'slug')
      ]);
      links.forEach((link) => {
        const isSame = (row) => row.slug === link.dataset.slug;
        link.querySelector('[data-likes]').textContent = (likes.find(isSame)?.count ?? 0).toLocaleString();
        link.querySelector('[data-comments]').textContent = comments.filter(isSame).length.toLocaleString();
      });
    } catch (err) {
      console.error('Failed to load reaction counts:', err);
    }
  };

  load();
  // 글에서 좋아요를 누르고 뒤로 오면 브라우저가 예전 화면을 되살리므로 다시 센다
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) load();
  });
})();
