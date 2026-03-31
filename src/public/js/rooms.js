const socket = io();

const createRoomForm = document.getElementById('createRoomForm');
const roomList = document.getElementById('roomList');
const chatMessages = document.getElementById('chatMessages');
const chatForm = document.getElementById('chatForm');
const chatInput = document.getElementById('chatInput');
const chatTitle = document.getElementById('chatTitle');
const shareRoomFileForm = document.getElementById('shareRoomFileForm');
const roomFileInput = document.getElementById('roomFileInput');
const inviteForm = document.getElementById('inviteForm');
const inviteRoomSelect = document.getElementById('inviteRoomSelect');
const inviteFriendSelect = document.getElementById('inviteFriendSelect');
const inviteSubmitButton = inviteForm?.querySelector('button[type="submit"]');
const pendingInvites = document.getElementById('pendingInvites');

const escapeHtml = (value = '') =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const isSafeDownloadUrl = (value = '') => typeof value === 'string' && value.startsWith('/api/files/download/');

let activeRoomId = null;
let currentUser = null;
let rooms = [];
let acceptedFriends = [];
let ownedRooms = [];

const getUserId = (user) => user?.id || user?._id || '';
const getDisplayName = (senderName, isSelf) => (isSelf ? 'You' : senderName || 'User');
const FILE_MESSAGE_PREFIX = '__FILE__::';

const parseFileMessage = (content) => {
  if (typeof content !== 'string' || !content.startsWith(FILE_MESSAGE_PREFIX)) return null;
  try {
    const payload = JSON.parse(content.slice(FILE_MESSAGE_PREFIX.length));
    if (!payload?.fileName || !payload?.downloadUrl || !isSafeDownloadUrl(payload.downloadUrl)) return null;
    return payload;
  } catch (error) {
    return null;
  }
};

const appendMessage = ({ senderName, senderId, content, isSystem = false }) => {
  if (!chatMessages) return;

  const currentUserId = getUserId(currentUser)?.toString();
  const normalizedSenderId = (senderId || '').toString();
  const isSelf = !isSystem && normalizedSenderId && normalizedSenderId === currentUserId;

  const row = document.createElement('div');
  row.className = `chat-row ${isSystem ? 'chat-row-system' : isSelf ? 'chat-row-self' : 'chat-row-other'}`;

  if (!isSystem && !isSelf) {
    const avatar = document.createElement('div');
    avatar.className = 'chat-avatar';
    avatar.textContent = '🙂';
    row.appendChild(avatar);
  }

  const bubble = document.createElement('div');
  bubble.className = `chat-bubble ${isSystem ? 'chat-bubble-system' : isSelf ? 'chat-bubble-self' : 'chat-bubble-other'}`;

  const meta = document.createElement('div');
  meta.className = 'chat-meta';
  meta.textContent = isSystem ? 'System' : getDisplayName(senderName, isSelf);

  const text = document.createElement('div');
  text.className = 'chat-text';
  const filePayload = !isSystem ? parseFileMessage(content) : null;

  bubble.appendChild(meta);

  if (filePayload) {
    bubble.classList.add('chat-bubble-file');

    const fileCard = document.createElement('div');
    fileCard.className = 'chat-file-card';

    const fileName = document.createElement('div');
    fileName.className = 'chat-file-name';
    fileName.textContent = filePayload.fileName;

    const fileActions = document.createElement('div');
    fileActions.className = 'chat-file-actions';

    const fileCode = document.createElement('span');
    fileCode.className = 'chat-file-code';
    fileCode.textContent = `Code: ${filePayload.code || '-'}`;

    const downloadBtn = document.createElement('button');
    downloadBtn.type = 'button';
    downloadBtn.className = 'btn btn-sm btn-outline-light chat-file-download';
    downloadBtn.textContent = '⬇';
    downloadBtn.title = 'Download file';
    downloadBtn.addEventListener('click', () => {
      const anchor = document.createElement('a');
      anchor.href = filePayload.downloadUrl;
      anchor.download = filePayload.fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    });

    fileActions.appendChild(fileCode);
    fileActions.appendChild(downloadBtn);
    fileCard.appendChild(fileName);
    fileCard.appendChild(fileActions);
    bubble.appendChild(fileCard);
  } else {
    text.textContent = content;
    bubble.appendChild(text);
  }

  row.appendChild(bubble);

  chatMessages.appendChild(row);
  chatMessages.scrollTop = chatMessages.scrollHeight;
};

const loadCurrentUser = async () => {
  try {
    const me = await api('/api/auth/me');
    currentUser = me.user;
  } catch (error) {
    showToast('Login required for room features');
  }
};

const loadRooms = async () => {
  try {
    const data = await api('/api/rooms');
    rooms = data.rooms || [];
    const currentUserId = getUserId(currentUser);
    ownedRooms = rooms.filter((room) => getUserId(room.owner) === currentUserId);

    roomList.innerHTML = data.rooms
      .map((room) => {
        const isOwner = getUserId(room.owner) === currentUserId;
        const safeRoomId = escapeHtml(room._id || '');
        const safeRoomName = escapeHtml(room.name || 'Room');
        const safeRoomCode = escapeHtml(room.code || '');
        const actionButton = isOwner
          ? `<button class="btn btn-sm btn-outline-danger room-delete-btn" data-id="${safeRoomId}">Delete Group</button>`
          : `<button class="btn btn-sm btn-outline-warning room-leave-btn" data-id="${safeRoomId}">Leave Group</button>`;

        return `
          <div class="d-flex gap-2 align-items-center">
            <button class="btn btn-outline-light btn-sm text-start flex-grow-1 room-btn" data-id="${safeRoomId}">${safeRoomName} <span class="small text-secondary">(${safeRoomCode})</span></button>
            ${actionButton}
          </div>
        `;
      })
      .join('');

    inviteRoomSelect.innerHTML = ownedRooms.length
      ? ownedRooms
          .map((room) => `<option value="${escapeHtml(room._id || '')}">${escapeHtml(room.name || 'Room')} (${escapeHtml(room.code || '')})</option>`)
          .join('')
      : '<option value="">No rooms available</option>';

    if (inviteSubmitButton) {
      inviteSubmitButton.disabled = !ownedRooms.length;
    }

    if (activeRoomId && ownedRooms.find((room) => room._id === activeRoomId)) {
      inviteRoomSelect.value = activeRoomId;
    }

    updateInviteFriends();

    document.querySelectorAll('.room-btn').forEach((button) => {
      button.addEventListener('click', () => activateRoom(button.dataset.id));
    });

    document.querySelectorAll('.room-delete-btn').forEach((button) => {
      button.addEventListener('click', async () => {
        try {
          await api(`/api/rooms/${button.dataset.id}`, { method: 'DELETE' });
          if (activeRoomId === button.dataset.id) {
            activeRoomId = null;
            chatMessages.innerHTML = '';
            chatTitle.textContent = 'Select a room';
          }
          await Promise.all([loadRooms(), loadPendingInvites()]);
        } catch (error) {
          showToast(error.message);
        }
      });
    });

    document.querySelectorAll('.room-leave-btn').forEach((button) => {
      button.addEventListener('click', async () => {
        try {
          await api(`/api/rooms/${button.dataset.id}/leave`, { method: 'POST' });
          if (activeRoomId === button.dataset.id) {
            activeRoomId = null;
            chatMessages.innerHTML = '';
            chatTitle.textContent = 'Select a room';
          }
          await Promise.all([loadRooms(), loadPendingInvites()]);
        } catch (error) {
          showToast(error.message);
        }
      });
    });
  } catch (error) {
    roomList.innerHTML = '<p class="text-danger">Failed to load rooms</p>';
  }
};

const activateRoom = async (roomId) => {
  activeRoomId = roomId;
  chatMessages.innerHTML = '';
  try {
    await api(`/api/rooms/${roomId}/join`, { method: 'POST' });
    const data = await api(`/api/rooms/${roomId}/messages`);
    data.messages.forEach((msg) =>
      appendMessage({
        senderName: msg.sender?.name,
        senderId: msg.sender?._id,
        content: msg.content
      })
    );
    socket.emit('join-room', { roomId });
    const room = rooms.find((item) => item._id === roomId);
    chatTitle.textContent = room?.name || roomId;
    inviteRoomSelect.value = roomId;
  } catch (error) {
    showToast(error.message);
  }
};

const loadAcceptedFriends = async () => {
  try {
    const data = await api('/api/friends');
    const currentUserId = getUserId(currentUser);
    const map = new Map();

    (data.requests || []).forEach((item) => {
      if (item.status !== 'accepted') return;
      const requesterId = getUserId(item.requester);
      const recipientId = getUserId(item.recipient);
      const friend = requesterId === currentUserId ? item.recipient : item.requester;
      const friendId = getUserId(friend);
      if (!friendId || friendId === currentUserId || map.has(friendId)) return;
      map.set(friendId, friend);
    });

    acceptedFriends = Array.from(map.values());
    updateInviteFriends();
  } catch (error) {
    inviteFriendSelect.innerHTML = '<option value="">Unable to load friends</option>';
  }
};

const updateInviteFriends = () => {
  const selectedRoomId = inviteRoomSelect?.value;
  const selectedRoom = rooms.find((room) => room._id === selectedRoomId);
  const memberSet = new Set((selectedRoom?.members || []).map((memberId) => memberId.toString()));

  const availableFriends = acceptedFriends.filter((friend) => !memberSet.has(getUserId(friend).toString()));

  inviteFriendSelect.innerHTML = availableFriends.length
    ? availableFriends
        .map(
          (friend) =>
            `<option value="${escapeHtml(getUserId(friend))}">${escapeHtml(friend.name || 'User')} (${escapeHtml(friend.email || '')})</option>`
        )
        .join('')
    : '<option value="">No eligible friends</option>';

  if (inviteSubmitButton) {
    inviteSubmitButton.disabled = !selectedRoom || !availableFriends.length;
  }
};

const loadPendingInvites = async () => {
  try {
    const data = await api('/api/rooms/invites/me');
    const invites = data.invites || [];

    pendingInvites.innerHTML = invites.length
      ? invites
          .map(
            (invite) => `
        <div class="border rounded p-2">
          <div><strong>${escapeHtml(invite.room?.name || 'Room')}</strong> <span class="small text-secondary">(${escapeHtml(invite.room?.code || '')})</span></div>
          <div class="small text-secondary">Invited by ${escapeHtml(invite.inviter?.name || 'User')}</div>
          <div class="d-flex gap-2 mt-2">
            <button class="btn btn-sm btn-success" data-invite-id="${escapeHtml(invite._id || '')}" data-action="accept">Accept</button>
            <button class="btn btn-sm btn-danger" data-invite-id="${escapeHtml(invite._id || '')}" data-action="reject">Reject</button>
          </div>
        </div>
      `
          )
          .join('')
      : '<div class="small text-secondary">No pending room invites</div>';

    pendingInvites.querySelectorAll('button[data-invite-id]').forEach((button) => {
      button.addEventListener('click', async () => {
        try {
          await api(`/api/rooms/invites/${button.dataset.inviteId}/respond`, {
            method: 'POST',
            body: JSON.stringify({ action: button.dataset.action })
          });
          await Promise.all([loadRooms(), loadPendingInvites()]);
        } catch (error) {
          showToast(error.message);
        }
      });
    });
  } catch (error) {
    pendingInvites.innerHTML = '<div class="small text-danger">Failed to load invites</div>';
  }
};

createRoomForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const formData = new FormData(createRoomForm);
  try {
    await api('/api/rooms', {
      method: 'POST',
      body: JSON.stringify({ name: formData.get('name') })
    });
    createRoomForm.reset();
    loadRooms();
  } catch (error) {
    showToast(error.message);
  }
});

chatForm?.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!activeRoomId || !chatInput.value.trim() || !currentUser) return;
  socket.emit('room-chat', {
    roomId: activeRoomId,
    content: chatInput.value.trim()
  });
  chatInput.value = '';
});

inviteForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const roomId = inviteRoomSelect.value;
  const inviteeId = inviteFriendSelect.value;

  if (!roomId || !inviteeId) {
    showToast('Select room and friend');
    return;
  }

  try {
    await api(`/api/rooms/${roomId}/invite`, {
      method: 'POST',
      body: JSON.stringify({ inviteeId })
    });
    showToast('Invite sent');
  } catch (error) {
    showToast(error.message);
  }
});

inviteRoomSelect?.addEventListener('change', () => {
  updateInviteFriends();
});

shareRoomFileForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!activeRoomId || !currentUser) {
    showToast('Select a room first');
    return;
  }

  const selectedFile = roomFileInput?.files?.[0];
  if (!selectedFile) {
    showToast('Choose a file first');
    return;
  }

  try {
    const formData = new FormData();
    formData.append('file', selectedFile);

    const response = await fetch(`/api/files/rooms/${activeRoomId}/upload`, {
      method: 'POST',
      credentials: 'include',
      body: formData
    });

    const uploadResult = await response.json();
    if (!response.ok) {
      throw new Error(uploadResult.message || 'Upload failed');
    }

    const code = uploadResult.file?.code;
    const downloadUrl = uploadResult.file?.downloadUrl;

    socket.emit('room-chat', {
      roomId: activeRoomId,
      content: `${FILE_MESSAGE_PREFIX}${JSON.stringify({
        fileName: selectedFile.name,
        code,
        downloadUrl
      })}`
    });

    shareRoomFileForm.reset();
  } catch (error) {
    showToast(error.message);
  }
});

socket.on('room-chat', (message) => {
  appendMessage({
    senderName: message.sender?.name,
    senderId: message.sender?._id,
    content: message.content
  });
});

socket.on('room-error', (message) => {
  showToast(message?.message || 'Room action failed');
});

loadCurrentUser().then(async () => {
  await Promise.all([loadRooms(), loadAcceptedFriends(), loadPendingInvites()]);
  if (activeRoomId) {
    const room = rooms.find((item) => item._id === activeRoomId);
    chatTitle.textContent = room ? room.name : 'Select a room';
  } else {
    chatTitle.textContent = 'Select a room';
  }
});
