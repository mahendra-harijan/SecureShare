const socket = io();

const sendForm = document.getElementById('sendForm');
const fileInput = document.getElementById('fileInput');
const sessionBox = document.getElementById('sessionBox');
const sessionCodeEl = document.getElementById('sessionCode');
const copyCodeBtn = document.getElementById('copyCodeBtn');
const qrImage = document.getElementById('qrImage');
const scanResult = document.getElementById('scanResult');
const senderStatus = document.getElementById('senderStatus');
const sendProgress = document.getElementById('sendProgress');

let activeCode = null;
let senderSessionToken = '';
let selectedFile = null;
let peerConnection = null;
let dataChannel = null;
let offerSent = false;

const copyText = async (value) => {
  const text = (value || '').trim();
  if (!text) {
    showToast('Nothing to copy yet');
    return;
  }

  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      document.execCommand('copy');
      textarea.remove();
    }

    showToast('Copied');
  } catch (error) {
    showToast('Copy failed');
  }
};

const updateProgress = (percent) => {
  const safe = Math.max(0, Math.min(100, Math.floor(percent)));
  sendProgress.style.width = `${safe}%`;
  sendProgress.textContent = `${safe}%`;
};

const deriveAesKey = async (code) => {
  const encoder = new TextEncoder();
  const hash = await crypto.subtle.digest('SHA-256', encoder.encode(code));
  return crypto.subtle.importKey('raw', hash, { name: 'AES-GCM' }, false, ['encrypt']);
};

const encryptFile = async (file, code) => {
  const key = await deriveAesKey(code);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plainBuffer = await file.arrayBuffer();
  const encryptedBuffer = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plainBuffer);
  return { encryptedBuffer, iv };
};

const sendEncryptedFile = async () => {
  if (!dataChannel || dataChannel.readyState !== 'open' || !selectedFile || !activeCode) return;

  senderStatus.textContent = 'Encrypting file (AES-256)...';
  const { encryptedBuffer, iv } = await encryptFile(selectedFile, activeCode);

  const metadata = {
    kind: 'meta',
    fileName: selectedFile.name,
    fileType: selectedFile.type,
    fileSize: selectedFile.size,
    iv: Array.from(iv),
    encryptedSize: encryptedBuffer.byteLength
  };

  dataChannel.send(JSON.stringify(metadata));
  senderStatus.textContent = 'Sending encrypted chunks...';

  const chunkSize = 16 * 1024;
  let offset = 0;

  while (offset < encryptedBuffer.byteLength) {
    const chunk = encryptedBuffer.slice(offset, offset + chunkSize);
    dataChannel.send(chunk);
    offset += chunk.byteLength;
    const pct = (offset / encryptedBuffer.byteLength) * 100;
    updateProgress(pct);
    socket.emit('transfer-progress', { code: activeCode, progress: pct });
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  dataChannel.send(JSON.stringify({ kind: 'end' }));
  senderStatus.textContent = 'Transfer complete';
  socket.emit('transfer-complete', { code: activeCode, token: senderSessionToken });

  await api(`/api/files/session/${activeCode}/complete`, {
    method: 'PATCH',
    headers: { 'X-Session-Token': senderSessionToken },
    body: JSON.stringify({ status: 'completed' })
  });
};

const initializeWebRtc = () => {
  peerConnection = new RTCPeerConnection({
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
  });

  dataChannel = peerConnection.createDataChannel('secure-file');
  dataChannel.onopen = () => {
    senderStatus.textContent = 'Receiver connected. Starting transfer...';
    sendEncryptedFile().catch((error) => {
      senderStatus.textContent = `Transfer failed: ${error.message}`;
    });
  };

  peerConnection.onicecandidate = (event) => {
    if (event.candidate) {
      socket.emit('webrtc-ice-candidate', { code: activeCode, candidate: event.candidate });
    }
  };
};

const createAndSendOffer = async () => {
  if (!peerConnection || offerSent || !activeCode) return;
  const offer = await peerConnection.createOffer();
  await peerConnection.setLocalDescription(offer);
  socket.emit('webrtc-offer', { code: activeCode, offer });
  offerSent = true;
};

socket.on('peer-status', async (payload) => {
  if (!activeCode || payload.role !== 'receiver' || !payload.connected) return;
  senderStatus.textContent = 'Receiver joined. Creating peer connection...';
  await createAndSendOffer();
});

socket.on('webrtc-answer', async ({ answer }) => {
  await peerConnection.setRemoteDescription(answer);
});

socket.on('webrtc-ice-candidate', async ({ candidate }) => {
  if (candidate) {
    await peerConnection.addIceCandidate(candidate);
  }
});

copyCodeBtn?.addEventListener('click', () => copyText(sessionCodeEl?.textContent || ''));

sendForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  selectedFile = fileInput.files[0];
  if (!selectedFile) return;

  try {
    const sessionResponse = await api('/api/files/session', {
      method: 'POST',
      body: JSON.stringify({
        fileName: selectedFile.name,
        fileSize: selectedFile.size,
        mimeType: selectedFile.type || 'application/octet-stream'
      })
    });

    activeCode = sessionResponse.session.code;
    senderSessionToken = sessionResponse.session.senderToken || '';
    sessionCodeEl.textContent = activeCode;
    qrImage.src = sessionResponse.qrCodeDataUrl;
    sessionBox.classList.remove('d-none');
    scanResult.textContent = `Malware scan: ${sessionResponse.malwareResult.reason}`;
    senderStatus.textContent = 'Session created. Waiting for receiver...';

    initializeWebRtc();
    socket.emit('join-transfer-session', { code: activeCode, role: 'sender', token: senderSessionToken });
  } catch (error) {
    showToast(error.message);
  }
});
