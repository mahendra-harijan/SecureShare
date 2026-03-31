const historyTable = document.getElementById('historyTable');

const escapeHtml = (value = '') =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const formatBytes = (bytes = 0) => {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(2)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
};

const loadHistory = async () => {
  if (!historyTable) return;
  try {
    const data = await api('/api/files/history');
    historyTable.innerHTML = data.history
      .map(
        (item) => `<tr>
          <td>${escapeHtml(item.fileName)}</td>
          <td>${formatBytes(item.fileSize)}</td>
          <td><span class="badge text-bg-secondary">${escapeHtml(item.status)}</span></td>
          <td>${escapeHtml(item.transferCode)}</td>
          <td>${new Date(item.createdAt).toLocaleString()}</td>
        </tr>`
      )
      .join('');
  } catch (error) {
    historyTable.innerHTML = '<tr><td colspan="5">Login required</td></tr>';
  }
};

loadHistory();
