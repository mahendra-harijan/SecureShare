const escapeHtml = (value = '') =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const api = async (url, options = {}) => {
  const res = await fetch(url, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || 'Request failed');
  }
  return data;
};

const showToast = (message) => {
  window.alert(message);
};

const setNavAuthState = async () => {
  const nav = document.getElementById('navAuthActions');
  if (!nav) return;
  try {
    const data = await api('/api/auth/me');
    nav.innerHTML = `
      <span class="small text-secondary align-self-center">${escapeHtml(data.user.name)}</span>
      <button class="btn btn-outline-warning btn-sm" id="logoutBtn">Logout</button>
    `;
    document.getElementById('logoutBtn')?.addEventListener('click', async () => {
      await api('/api/auth/logout', { method: 'POST' });
      window.location.href = '/';
    });
  } catch (error) {
    nav.innerHTML = `
      <a class="btn btn-outline-light btn-sm" href="/login">Login</a>
      <a class="btn btn-primary btn-sm" href="/register">Register</a>
    `;
  }
};

setNavAuthState();
