const requestForm = document.getElementById('friendRequestForm');
const requestEmailInput = document.getElementById('friendEmailInput');
const receivedRequestsList = document.getElementById('receivedRequestsList');
const sentRequestsList = document.getElementById('sentRequestsList');
const friendsList = document.getElementById('friendsList');

const escapeHtml = (value = '') =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const renderEmpty = (element, text) => {
  if (!element) return;
  element.innerHTML = `<p class="text-muted mb-0">${escapeHtml(text)}</p>`;
};

const loadReceivedRequests = async () => {
  if (!receivedRequestsList) return;
  try {
    const data = await api('/api/friends/requests/received');
    const requests = data.requests || [];

    if (requests.length === 0) {
      renderEmpty(receivedRequestsList, 'No received requests');
      return;
    }

    receivedRequestsList.innerHTML = requests
      .map((item) => {
        const requesterName = item.requester?.name || 'Unknown';
        const requesterEmail = item.requester?.email || '';
        const requestId = item._id || '';
        return `
          <div class="border rounded p-3 mb-2">
            <div class="d-flex justify-content-between align-items-center">
              <div>
                <strong>${escapeHtml(requesterName)}</strong>
                <div class="small text-secondary">${escapeHtml(requesterEmail)}</div>
              </div>
              <div class="d-flex gap-2">
                <button class="btn btn-sm btn-success" data-action="accept" data-id="${escapeHtml(requestId)}">Accept</button>
                <button class="btn btn-sm btn-danger" data-action="reject" data-id="${escapeHtml(requestId)}">Reject</button>
              </div>
            </div>
          </div>
        `;
      })
      .join('');
  } catch (error) {
    renderEmpty(receivedRequestsList, 'Error loading requests');
  }
};

const loadSentRequests = async () => {
  if (!sentRequestsList) return;
  try {
    const data = await api('/api/friends/requests/sent');
    const requests = data.requests || [];

    if (requests.length === 0) {
      renderEmpty(sentRequestsList, 'No sent requests');
      return;
    }

    sentRequestsList.innerHTML = requests
      .map((item) => {
        const recipientName = item.recipient?.name || 'Unknown';
        const recipientEmail = item.recipient?.email || '';
        return `
          <div class="border rounded p-3 mb-2">
            <strong>${escapeHtml(recipientName)}</strong>
            <div class="small text-secondary">${escapeHtml(recipientEmail)}</div>
            <div class="small text-warning mt-2">⏳ Request sent</div>
          </div>
        `;
      })
      .join('');
  } catch (error) {
    renderEmpty(sentRequestsList, 'Error loading requests');
  }
};

const loadAcceptedFriends = async () => {
  if (!friendsList) return;
  try {
    const data = await api('/api/friends/accepted');
    const friends = data.friends || [];

    if (friends.length === 0) {
      renderEmpty(friendsList, 'No friends yet');
      return;
    }

    friendsList.innerHTML = friends
      .map((friend) => `
        <div class="border rounded p-3 mb-2">
          <strong>${escapeHtml(friend.name || 'Unknown')}</strong>
          <div class="small text-secondary">${escapeHtml(friend.email || '')}</div>
        </div>
      `)
      .join('');
  } catch (error) {
    renderEmpty(friendsList, 'Error loading friends');
  }
};

const loadAll = async () => {
  await Promise.all([loadReceivedRequests(), loadSentRequests(), loadAcceptedFriends()]);
};

const sendFriendRequest = async (email) => {
  return api('/api/friends/request', {
    method: 'POST',
    body: JSON.stringify({ email })
  });
};

requestForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  event.stopPropagation();

  const email = String(requestEmailInput?.value || '').trim();
  if (!email) {
    showToast('Email is required');
    return false;
  }

  const submitButton = requestForm.querySelector('button[type="submit"]');
  if (submitButton) submitButton.disabled = true;

  try {
    await sendFriendRequest(email);
    showToast('Friend request sent');
    requestForm.reset();
    await loadAll();
  } catch (error) {
    showToast(error.message || 'Unable to send friend request');
  } finally {
    if (submitButton) submitButton.disabled = false;
  }

  return false;
});

receivedRequestsList?.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action][data-id]');
  if (!button) return;

  const action = button.dataset.action;
  const requestId = button.dataset.id;
  if (!action || !requestId) return;

  try {
    await api('/api/friends/respond', {
      method: 'POST',
      body: JSON.stringify({ requestId, action })
    });
    showToast(action === 'accept' ? 'Friend request accepted' : 'Friend request rejected');
    await loadAll();
  } catch (error) {
    showToast(error.message || 'Unable to update request');
  }
});

const init = async () => {
  await loadAll();
  setInterval(loadAll, 5000);
};

init();
