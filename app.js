// ★ Step 6에서 배포한 본인 Neon Functions 주소로 교체하세요 (끝에 슬래시 없음!)
// const API_BASE = 'https://br-patient-sun-bi8imtcd-boardapi.compute.c-5.ap-southeast-1.aws.neon.tech';
const API_BASE = 'https://neonsvc.kakaolab.shop';

const CAT_LABEL = { notice: '공지', free: '자유', qna: '질문', data: '자료' };
const state = { category: '', q: '', sort: 'latest', page: 1, currentPost: null, editingId: null, newFiles: [], removeKeys: [] };
const $ = (id) => document.getElementById(id);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const fmtDate = (iso) => new Date(iso).toLocaleDateString('ko-KR', { year: '2-digit', month: '2-digit', day: '2-digit' });

function toast(msg) {
  const el = $('toast');
  el.textContent = msg; el.classList.remove('hidden');
  clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.add('hidden'), 2400);
}

function showView(name) {
  ['listView', 'detailView', 'formView'].forEach((v) => $(v).classList.toggle('hidden', v !== name));
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function api(path, opts = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `요청 실패 (${res.status})`);
  return data;
}

async function toWebP(file, maxW = 1600, q = 0.82) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxW / bmp.width);
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return await new Promise((res) => c.toBlob(res, 'image/webp', q));
}

async function loadPosts() {
  showView('listView');
  $('listLoading').classList.remove('hidden');
  $('emptyState').classList.add('hidden');
  $('postRows').innerHTML = '';
  try {
    const qs = new URLSearchParams({ category: state.category, q: state.q, sort: state.sort, page: state.page, limit: 10 });
    const data = await api(`/api/posts?${qs}`);
    $('listLoading').classList.add('hidden');
    if (!data.items.length) { $('emptyState').classList.remove('hidden'); $('pagination').innerHTML = ''; return; }
    $('postRows').innerHTML = data.items.map((p) => `
      <tr class="${p.is_pinned ? 'pinned' : ''}" data-id="${p.id}">
        <td class="col-cat"><span class="badge badge-${p.category}">${p.is_pinned ? '📌 ' : ''}${CAT_LABEL[p.category] || p.category}</span></td>
        <td><div class="post-title-cell">
          <span>${esc(p.title)}</span>
          ${p.image_count > 0 ? `<span class="meta-pill">🖼 ${p.image_count}</span>` : ''}
          ${p.comment_count > 0 ? `<span class="meta-pill meta-cmt">[${p.comment_count}]</span>` : ''}
        </div></td>
        <td class="col-author muted">${esc(p.author_name)}</td>
        <td class="col-date muted">${fmtDate(p.created_at)}</td>
        <td class="col-views muted">${p.view_count}</td>
      </tr>`).join('');
    $('postRows').querySelectorAll('tr').forEach((tr) => tr.onclick = () => openDetail(tr.dataset.id));
    renderPagination(data.page, data.totalPages);
  } catch (err) {
    $('listLoading').classList.add('hidden');
    toast(err.message);
  }
}

function renderPagination(cur, total) {
  let html = '';
  for (let i = 1; i <= total; i++) {
    html += `<button class="page-btn ${i === cur ? 'active' : ''}" data-page="${i}">${i}</button>`;
  }
  $('pagination').innerHTML = html;
  $('pagination').querySelectorAll('button').forEach((b) => b.onclick = () => { state.page = Number(b.dataset.page); loadPosts(); });
}

async function openDetail(id) {
  try {
    const p = await api(`/api/posts/${id}`);
    state.currentPost = p;
    $('dCat').className = `badge badge-${p.category}`;
    $('dCat').textContent = CAT_LABEL[p.category] || p.category;
    $('dTitle').textContent = p.title;
    $('dMeta').textContent = `${p.author_name} · ${fmtDate(p.created_at)} · 조회 ${p.view_count}`;
    $('dContent').textContent = p.content;
    $('dImages').innerHTML = p.images.map((i) => `<img src="${i.url}" alt="첨부 이미지" loading="lazy">`).join('');
    $('dImages').querySelectorAll('img').forEach((img) => img.onclick = () => {
      $('lightboxImg').src = img.src; $('lightbox').classList.remove('hidden');
    });
    renderComments(p.comments || []);
    showView('detailView');
  } catch (err) { toast(err.message); }
}

function renderComments(list) {
  $('commentCount').textContent = list.length;
  $('commentList').innerHTML = list.map((c) => `
    <div class="comment-item">
      <div><strong>${esc(c.author_name)}</strong> <span class="muted">${fmtDate(c.created_at)}</span><div>${esc(c.content)}</div></div>
      <button class="btn btn-ghost" data-del-cmt="${c.id}">삭제</button>
    </div>`).join('') || '<p class="muted">첫 댓글을 남겨 보세요.</p>';
  $('commentList').querySelectorAll('[data-del-cmt]').forEach((b) => b.onclick = async () => {
    if (!confirm('댓글을 삭제할까요?')) return;
    await api(`/api/comments/${b.dataset.delCmt}`, { method: 'DELETE' });
    openDetail(state.currentPost.id);
  });
}

function openForm(post = null) {
  state.editingId = post ? post.id : null;
  state.newFiles = []; state.removeKeys = [];
  $('formHeading').textContent = post ? '게시글 수정' : '새 글 작성';
  $('fCategory').value = post?.category || 'free';
  $('fAuthor').value = post?.author_name || '김주니어';
  $('fPinned').checked = Boolean(post?.is_pinned);
  $('fTitle').value = post?.title || '';
  $('fContent').value = post?.content || '';
  $('uploadStatus').textContent = '';
  renderThumbs(post?.images || []);
  showView('formView');
}

function renderThumbs(existing = state.currentPost?.images || []) {
  const kept = existing.filter((i) => !state.removeKeys.includes(i.object_key));
  $('existingThumbs').innerHTML = state.editingId ? kept.map((i) => `
    <div class="thumb"><img src="${i.url}" alt="기존"><button type="button" data-rm-key="${i.object_key}">×</button></div>`).join('') : '';
  $('existingThumbs').querySelectorAll('[data-rm-key]').forEach((b) => b.onclick = () => { state.removeKeys.push(b.dataset.rmKey); renderThumbs(); });
  $('newThumbs').innerHTML = state.newFiles.map((f, idx) => `
    <div class="thumb"><img src="${URL.createObjectURL(f)}" alt="새 이미지"><button type="button" data-rm-new="${idx}">×</button></div>`).join('');
  $('newThumbs').querySelectorAll('[data-rm-new]').forEach((b) => b.onclick = () => { state.newFiles.splice(Number(b.dataset.rmNew), 1); renderThumbs(); });
}

function addFiles(fileList) {
  for (const f of fileList) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) { toast('JPEG/PNG/WebP만 가능합니다.'); continue; }
    state.newFiles.push(f);
  }
  renderThumbs();
}

async function uploadFiles(postId) {
  const uploaded = [];
  for (let i = 0; i < state.newFiles.length; i++) {
    $('uploadStatus').textContent = `이미지 압축 및 업로드 중... (${i + 1}/${state.newFiles.length})`;
    const blob = await toWebP(state.newFiles[i]);
    const { key, uploadUrl } = await api('/api/uploads/presign', {
      method: 'POST', body: JSON.stringify({ postId, contentType: 'image/webp', sizeBytes: blob.size }),
    });
    const put = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'image/webp' }, body: blob });
    if (!put.ok) throw new Error('이미지 업로드에 실패했습니다.');
    uploaded.push({ key, mimeType: 'image/webp', sizeBytes: blob.size });
  }
  return uploaded;
}

$('goHome').onclick = () => { state.page = 1; loadPosts(); };
$('openWriteBtn').onclick = () => openForm(null);
$('backToListBtn').onclick = () => loadPosts();
$('cancelFormBtn').onclick = () => state.editingId ? openDetail(state.editingId) : loadPosts();
$('editPostBtn').onclick = () => openForm(state.currentPost);
$('lightbox').onclick = () => $('lightbox').classList.add('hidden');
$('catTabs').querySelectorAll('.tab').forEach((t) => t.onclick = () => {
  $('catTabs').querySelectorAll('.tab').forEach((x) => x.classList.remove('active'));
  t.classList.add('active'); state.category = t.dataset.cat; state.page = 1; loadPosts();
});
$('sortSelect').onchange = () => { state.sort = $('sortSelect').value; state.page = 1; loadPosts(); };
$('searchBtn').onclick = () => { state.q = $('searchInput').value.trim(); state.page = 1; loadPosts(); };
$('searchInput').onkeydown = (e) => { if (e.key === 'Enter') $('searchBtn').click(); };

const dz = $('dropzone');
dz.onclick = () => $('fImages').click();
$('fImages').onchange = (e) => addFiles(e.target.files);
dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('drag'); };
dz.ondragleave = () => dz.classList.remove('drag');
dz.ondrop = (e) => { e.preventDefault(); dz.classList.remove('drag'); addFiles(e.dataTransfer.files); };

$('postForm').onsubmit = async (e) => {
  e.preventDefault();
  $('submitPostBtn').disabled = true;
  try {
    const postId = state.editingId || crypto.randomUUID();
    const images = state.newFiles.length ? await uploadFiles(postId) : [];
    if (state.editingId) {
      await api(`/api/posts/${state.editingId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          category: $('fCategory').value, title: $('fTitle').value, content: $('fContent').value,
          isPinned: $('fPinned').checked, removeImageKeys: state.removeKeys, addImages: images,
        }),
      });
      toast('수정되었습니다.');
      openDetail(state.editingId);
    } else {
      await api('/api/posts', {
        method: 'POST',
        body: JSON.stringify({
          id: postId, category: $('fCategory').value, authorName: $('fAuthor').value,
          isPinned: $('fPinned').checked, title: $('fTitle').value, content: $('fContent').value, images,
        }),
      });
      toast('게시글이 등록되었습니다.');
      state.page = 1; loadPosts();
    }
  } catch (err) { toast(err.message); }
  finally { $('submitPostBtn').disabled = false; $('uploadStatus').textContent = ''; }
};

$('deletePostBtn').onclick = async () => {
  if (!confirm('게시글과 첨부 이미지를 모두 삭제할까요?')) return;
  try {
    await api(`/api/posts/${state.currentPost.id}`, { method: 'DELETE' });
    toast('삭제되었습니다.');
    loadPosts();
  } catch (err) { toast(err.message); }
};

$('commentForm').onsubmit = async (e) => {
  e.preventDefault();
  try {
    await api(`/api/posts/${state.currentPost.id}/comments`, {
      method: 'POST', body: JSON.stringify({ authorName: $('cAuthor').value, content: $('cContent').value }),
    });
    $('cContent').value = '';
    toast('댓글이 등록되었습니다.');
    openDetail(state.currentPost.id);
  } catch (err) { toast(err.message); }
};

loadPosts();