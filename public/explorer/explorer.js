// ── Auth state ─────────────────────────────────────────────────────────────
const TOKEN_KEY = 'wof_token';
let authMode = 'login'; // 'login' | 'register'

function getToken() { return localStorage.getItem(TOKEN_KEY); }
function setToken(t) { localStorage.setItem(TOKEN_KEY, t); }
function clearToken() { localStorage.removeItem(TOKEN_KEY); }

function authFetch(url, opts = {}) {
  const token = getToken();
  return fetch(url, {
    ...opts,
    headers: { ...(opts.headers ?? {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
}

function toggleAuthMode() {
  authMode = authMode === 'login' ? 'register' : 'login';
  const isLogin = authMode === 'login';
  document.getElementById('authTitle').textContent     = isLogin ? 'Sign In' : 'Register';
  document.getElementById('authSubmitBtn').textContent = isLogin ? 'Sign In' : 'Create Account';
  document.getElementById('authSwitch').innerHTML      = isLogin
    ? 'No account? <a onclick="toggleAuthMode()">Register</a>'
    : 'Have an account? <a onclick="toggleAuthMode()">Sign in</a>';
  document.getElementById('authError').textContent = '';
}

async function submitAuth() {
  const username = document.getElementById('authUsername').value.trim();
  const password = document.getElementById('authPassword').value;
  const errEl    = document.getElementById('authError');
  const btn      = document.getElementById('authSubmitBtn');

  if (!username || !password) { errEl.textContent = 'Please fill in all fields.'; return; }

  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>';
  errEl.textContent = '';

  try {
    const endpoint = authMode === 'login' ? '/api/user/login' : '/api/user/register';
    const res  = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const json = await res.json();
    if (!json.status) throw new Error(json.message);

    if (authMode === 'register') {
      authMode = 'login';
      const loginRes  = await fetch('/api/user/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const loginJson = await loginRes.json();
      if (!loginJson.status) throw new Error(loginJson.message);
      setToken(loginJson.token);
    } else {
      setToken(json.token);
    }

    showApp(username);
  } catch (e) {
    errEl.textContent = e.message;
  } finally {
    btn.disabled = false;
    btn.textContent = authMode === 'login' ? 'Sign In' : 'Create Account';
  }
}

function showApp(username) {
  document.getElementById('authModal').classList.remove('open');
  document.getElementById('appShell').style.display = 'block';
  document.getElementById('headerUser').textContent = username ?? '';
  loadFiles();
}

function logout() {
  clearToken();
  document.getElementById('appShell').style.display = 'none';
  document.getElementById('authUsername').value = '';
  document.getElementById('authPassword').value = '';
  document.getElementById('authError').textContent = '';
  document.getElementById('authModal').classList.add('open');
}

// ── File Explorer ──────────────────────────────────────────────────────────
let allData = [];

const EXT_ICON = {
  '.docx':'📄','.doc':'📄','.hwdt':'📄','.odt':'📄','.rtf':'📄','.txt':'📝',
  '.xlsx':'📊','.xls':'📊','.ods':'📊','.csv':'📊',
  '.pptx':'📑','.ppt':'📑','.odp':'📑','.pdf':'📕',
};
const icon = ext => EXT_ICON[ext] || '📁';

function formatSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}
function formatDate(iso) { return new Date(iso).toLocaleString(); }

async function loadFiles() {
  document.getElementById('container').innerHTML = '<div class="loading">Loading…</div>';
  document.getElementById('statusBar').textContent = 'Fetching file list…';
  try {
    const res = await authFetch('/api/file/list');
    if (res.status === 401) { logout(); return; }
    const json = await res.json();
    if (!json.status) throw new Error(json.message);
    allData = json.data;
    renderAll();
  } catch (e) {
    document.getElementById('container').innerHTML = `<div class="empty">Error: ${e.message}</div>`;
    document.getElementById('statusBar').textContent = 'Failed to load files.';
  }
}

function renderAll() {
  const query = document.getElementById('searchInput').value.toLowerCase();
  const container = document.getElementById('container');
  const filtered = allData.map(group => ({
    ...group,
    files: group.files.filter(f => f.name.toLowerCase().includes(query))
  })).filter(g => g.files.length > 0);

  if (filtered.length === 0) {
    container.innerHTML = '<div class="empty">No files found.</div>';
    updateStatus(0); return;
  }

  let total = 0;
  container.innerHTML = filtered.map(group => {
    total += group.files.length;
    const rows = group.files.map(f => {
      const ext = f.ext.replace('.', '');
      const actions = [
        f.can_delete
          ? `<button class="btn btn-danger" onclick="deleteFile(${f.file_id},'${f.name}',this)">Delete</button>`
          : '',
        f.is_owner
          ? `<button class="btn-perm" onclick="openPermModal(${f.file_id},'${f.name.replace(/'/g,"\\'")}')">🔒 Permissions</button>`
          : '',
      ].filter(Boolean).join(' ');

      return `<tr>
        <td>
          <a class="file-link" onclick="openEditor('${group.storage_id}', '${encodeURIComponent(f.name)}')">
            ${icon(f.ext)} ${f.name}
          </a>
        </td>
        <td><span class="ext-badge ${ext}">${ext || '—'}</span></td>
        <td>${formatSize(f.size)}</td>
        <td>${formatDate(f.modifiedAt)}</td>
        <td>${actions}</td>
      </tr>`;
    }).join('');

    return `<div class="storage-group">
      <h2>👤 ${group.owner_name} <span class="badge">${group.files.length}</span></h2>
      <table>
        <thead><tr><th>Name</th><th>Type</th><th>Size</th><th>Modified</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
  }).join('');

  updateStatus(total);
}

function updateStatus(total) {
  const q = document.getElementById('searchInput').value;
  document.getElementById('statusBar').textContent =
    q ? `${total} file(s) matching "${q}"` : `${total} file(s) in storage`;
}

async function openEditor(storage_id, filename) {
  document.getElementById('statusBar').textContent = 'Opening editor…';
  try {
    const res = await authFetch(`/api/file/editor-url/${storage_id}/${filename}`);
    if (res.status === 401) { logout(); return; }
    const json = await res.json();
    if (!json.status) throw new Error(json.message);
    window.open(json.url, '_blank');
    document.getElementById('statusBar').textContent = 'Editor opened.';
  } catch (e) {
    alert('Could not open editor: ' + e.message);
    document.getElementById('statusBar').textContent = 'Ready';
  }
}

async function deleteFile(fileId, filename, btn) {
  if (!confirm(`Delete "${filename}"?`)) return;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>';
  try {
    const res = await authFetch(`/api/file/${fileId}`, { method: 'DELETE' });
    if (res.status === 401) { logout(); return; }
    const json = await res.json();
    if (!json.status) throw new Error(json.message);
    await loadFiles();
  } catch (e) {
    alert('Delete failed: ' + e.message);
    btn.disabled = false;
    btn.textContent = 'Delete';
  }
}

// ── Upload modal ───────────────────────────────────────────────────────────
let _uploadFile = null;

function _setDropzoneFile(file) {
  _uploadFile = file;
  const dropzone = document.getElementById('dropzone');
  if (file) {
    document.getElementById('dropzoneIdle').style.display = 'none';
    document.getElementById('dropzoneSelected').style.display = 'block';
    document.getElementById('dropzoneFilename').textContent = file.name;
    document.getElementById('dropzoneFilesize').textContent = formatSize(file.size);
    dropzone.classList.add('has-file');
    dropzone.classList.remove('dragover');
  } else {
    document.getElementById('dropzoneIdle').style.display = 'block';
    document.getElementById('dropzoneSelected').style.display = 'none';
    dropzone.classList.remove('has-file', 'dragover');
  }
}

function clearUploadFile(e) {
  e.stopPropagation();
  document.getElementById('uploadInput').value = '';
  _setDropzoneFile(null);
}

function openUploadModal() {
  _setDropzoneFile(null);
  document.getElementById('uploadInput').value = '';
  document.getElementById('uploadError').textContent = '';
  document.getElementById('uploadProgress').style.display = 'none';
  document.getElementById('uploadProgressBar').style.width = '0';
  document.getElementById('uploadProgressLabel').textContent = '0%';
  document.getElementById('uploadModal').classList.add('open');
}
function closeUploadModal() {
  document.getElementById('uploadModal').classList.remove('open');
}

// Wire up file input change and drag/drop after DOM ready (handled in init)
function _initDropzone() {
  const dz    = document.getElementById('dropzone');
  const input = document.getElementById('uploadInput');

  input.addEventListener('change', () => {
    if (input.files[0]) _setDropzoneFile(input.files[0]);
  });

  dz.addEventListener('dragenter', e => { e.preventDefault(); dz.classList.add('dragover'); });
  dz.addEventListener('dragover',  e => { e.preventDefault(); dz.classList.add('dragover'); });
  dz.addEventListener('dragleave', e => { if (!dz.contains(e.relatedTarget)) dz.classList.remove('dragover'); });
  dz.addEventListener('drop', e => {
    e.preventDefault();
    dz.classList.remove('dragover');
    const file = e.dataTransfer.files[0];
    if (file) _setDropzoneFile(file);
  });
}

async function submitUpload() {
  const errEl = document.getElementById('uploadError');
  const btn   = document.getElementById('uploadSubmitBtn');
  errEl.textContent = '';

  const file = _uploadFile || document.getElementById('uploadInput').files[0];
  if (!file) { errEl.textContent = 'Please select or drop a file.'; return; }

  const formData = new FormData();
  formData.append('file', file);

  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Uploading…';
  document.getElementById('uploadProgress').style.display = 'block';

  try {
    await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/file/upload');
      xhr.setRequestHeader('Authorization', `Bearer ${getToken()}`);

      xhr.upload.onprogress = e => {
        if (e.lengthComputable) {
          const pct = Math.round((e.loaded / e.total) * 100);
          document.getElementById('uploadProgressBar').style.width = pct + '%';
          document.getElementById('uploadProgressLabel').textContent = pct + '%';
        }
      };

      xhr.onload = () => {
        const json = JSON.parse(xhr.responseText);
        if (xhr.status === 401) { logout(); reject(new Error('Session expired.')); return; }
        if (!json.status) reject(new Error(json.message));
        else resolve(json);
      };
      xhr.onerror = () => reject(new Error('Network error.'));
      xhr.send(formData);
    });

    closeUploadModal();
    await loadFiles();
  } catch (e) {
    errEl.textContent = e.message;
  } finally {
    btn.disabled = false;
    btn.innerHTML = '⬆ Upload';
  }
}

// ── New file modal ─────────────────────────────────────────────────────────
function openNewModal() {
  document.getElementById('newFilename').value = '';
  document.getElementById('newModal').classList.add('open');
  document.getElementById('newFilename').focus();
}
function closeNewModal() {
  document.getElementById('newModal').classList.remove('open');
}

async function submitNew() {
  const filename = document.getElementById('newFilename').value.trim();
  if (!filename) { alert('Please enter a filename.'); return; }

  const btn = document.getElementById('newSubmitBtn');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Opening…';

  try {
    const res = await authFetch('/api/file/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename }),
    });
    if (res.status === 401) { logout(); return; }
    const json = await res.json();
    if (!json.status) throw new Error(json.message);
    closeNewModal();
    window.open(json.url, '_blank');
    await loadFiles();
  } catch (e) {
    alert('Error: ' + e.message);
  } finally {
    btn.disabled = false;
    btn.innerHTML = 'Open Editor';
  }
}

// ── Permissions modal ──────────────────────────────────────────────────────
let currentPermFileId = null;

async function openPermModal(fileId, filename) {
  currentPermFileId = fileId;
  document.getElementById('permModalTitle').textContent = `Permissions: ${filename}`;
  document.getElementById('permUsername').value = '';
  document.getElementById('permRead').checked = true;
  document.getElementById('permWrite').checked = false;
  document.getElementById('permDelete').checked = false;
  document.getElementById('permError').textContent = '';
  document.getElementById('permTableBody').innerHTML = '<tr><td colspan="4" style="color:#94a3b8;text-align:center">Loading…</td></tr>';
  document.getElementById('permModal').classList.add('open');
  await refreshPermTable(fileId);
}

function closePermModal() {
  document.getElementById('permModal').classList.remove('open');
  currentPermFileId = null;
}

async function refreshPermTable(fileId) {
  try {
    const res = await authFetch(`/api/file/${fileId}/permissions`);
    if (res.status === 401) { logout(); return; }
    const json = await res.json();
    if (!json.status) throw new Error(json.message);
    const tbody = document.getElementById('permTableBody');
    if (json.data.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" style="color:#94a3b8;text-align:center">No shared users</td></tr>';
      return;
    }
    tbody.innerHTML = json.data.map(p => `
      <tr>
        <td>${p.username}</td>
        <td><input type="checkbox" ${p.can_read ? 'checked' : ''} onchange="quickSavePerm(${fileId},'${p.username}',this)" /></td>
        <td><input type="checkbox" ${p.can_write ? 'checked' : ''} onchange="quickSavePerm(${fileId},'${p.username}',this)" /></td>
      </tr>`).join('');
  } catch (e) {
    document.getElementById('permTableBody').innerHTML = `<tr><td colspan="4" style="color:#ef4444">${e.message}</td></tr>`;
  }
}

async function quickSavePerm(fileId, username, checkbox) {
  const row = checkbox.closest('tr');
  const checks = row.querySelectorAll('input[type=checkbox]');
  try {
    const res = await authFetch(`/api/file/${fileId}/permissions`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username,
        can_read:   checks[0].checked,
        can_write:  checks[1].checked,
        can_delete: false,
      }),
    });
    if (res.status === 401) { logout(); return; }
    const json = await res.json();
    if (!json.status) throw new Error(json.message);
  } catch (e) {
    alert('Failed to update permission: ' + e.message);
    checkbox.checked = !checkbox.checked;
  }
}

async function submitPermission() {
  const username   = document.getElementById('permUsername').value.trim();
  const can_read   = document.getElementById('permRead').checked;
  const can_write  = document.getElementById('permWrite').checked;
  const errEl      = document.getElementById('permError');
  errEl.textContent = '';

  if (!username) { errEl.textContent = 'Username is required.'; return; }

  const btn = document.getElementById('permSaveBtn');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>';

  try {
    const res = await authFetch(`/api/file/${currentPermFileId}/permissions`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, can_read, can_write, can_delete: false }),
    });
    if (res.status === 401) { logout(); return; }
    const json = await res.json();
    if (!json.status) throw new Error(json.message);
    document.getElementById('permUsername').value = '';
    await refreshPermTable(currentPermFileId);
  } catch (e) {
    errEl.textContent = e.message;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Save';
  }
}

// ── Event listeners & boot ─────────────────────────────────────────────────
document.getElementById('uploadModal').addEventListener('click', e => {
  if (e.target === e.currentTarget) closeUploadModal();
});
document.getElementById('newModal').addEventListener('click', e => {
  if (e.target === e.currentTarget) closeNewModal();
});
document.getElementById('permModal').addEventListener('click', e => {
  if (e.target === e.currentTarget) closePermModal();
});
['authUsername', 'authPassword'].forEach(id => {
  document.getElementById(id).addEventListener('keydown', e => {
    if (e.key === 'Enter') submitAuth();
  });
});

(function init() {
  _initDropzone();
  const token = getToken();
  if (token) {
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      showApp(payload.username);
    } catch {
      logout();
    }
  }
})();
