const socket = io();

const receiveForm = document.getElementById('receiveForm');
const codeInput = document.getElementById('codeInput');
const scanQrBtn = document.getElementById('scanQrBtn');
const stopScanQrBtn = document.getElementById('stopScanQrBtn');
const qrVideoPreview = document.getElementById('qrVideoPreview');
const receiverStatus = document.getElementById('receiverStatus');
const receiveProgress = document.getElementById('receiveProgress');
const receiverFileMeta = document.getElementById('receiverFileMeta');

let activeCode = new URLSearchParams(window.location.search).get('code') || '';
let receiverSessionToken = new URLSearchParams(window.location.search).get('t') || '';
let peerConnection = null;
let chunks = [];
let expectedSize = 0;
let receivedSize = 0;
let meta = null;
let qrScanTimer = null;
let qrScanStream = null;
let qrDetector = null;

const extractCodeAndToken = (rawCodeValue, currentToken = '') => {
  const directCode = (rawCodeValue || '').trim();
  const fallbackToken = (currentToken || '').trim();

  if (/^https?:\/\//i.test(directCode)) {
    try {
      const parsedUrl = new URL(directCode);
      const parsedCode = (parsedUrl.searchParams.get('code') || '').trim();
      const parsedToken = (parsedUrl.searchParams.get('t') || '').trim();
      return { code: parsedCode.toUpperCase(), token: parsedToken || fallbackToken };
    } catch (error) {
      return { code: directCode.toUpperCase(), token: fallbackToken };
    }
  }

  if (directCode.includes(':')) {
    const [codePart, tokenPart] = directCode.split(':');
    return { code: (codePart || '').trim().toUpperCase(), token: (tokenPart || '').trim() || fallbackToken };
  }

  return { code: directCode.toUpperCase(), token: fallbackToken };
};

const stopQrScanner = () => {
  if (qrScanTimer) {
    clearInterval(qrScanTimer);
    qrScanTimer = null;
  }

  if (qrScanStream) {
    qrScanStream.getTracks().forEach((track) => track.stop());
    qrScanStream = null;
  }

  if (qrVideoPreview) {
    qrVideoPreview.srcObject = null;
    qrVideoPreview.classList.add('d-none');
  }

  stopScanQrBtn?.classList.add('d-none');
};

const startQrScanner = async () => {
  if (!qrVideoPreview || !scanQrBtn) return;

  if (!('BarcodeDetector' in window) || !navigator.mediaDevices?.getUserMedia) {
    showToast('QR scan is not supported in this browser');
    return;
  }

  try {
    qrDetector = qrDetector || new window.BarcodeDetector({ formats: ['qr_code'] });
    qrScanStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false
    });

    qrVideoPreview.srcObject = qrScanStream;
    qrVideoPreview.classList.remove('d-none');
    stopScanQrBtn?.classList.remove('d-none');
    receiverStatus.textContent = 'Scanning QR code...';

    qrScanTimer = setInterval(async () => {
      if (!qrDetector || !qrVideoPreview || qrVideoPreview.readyState < 2) return;

      try {
        const detected = await qrDetector.detect(qrVideoPreview);
        const rawValue = detected?.[0]?.rawValue;
        if (!rawValue) return;

        stopQrScanner();
        codeInput.value = rawValue;
        await connect(rawValue);
      } catch (error) {
        // Continue scanning until a valid frame is detected.
      }
    }, 350);
  } catch (error) {
    stopQrScanner();
    showToast('Unable to access camera for QR scanning');
  }
};

const updateProgress = (percent) => {
  const safe = Math.max(0, Math.min(100, Math.floor(percent)));
  receiveProgress.style.width = `${safe}%`;
  receiveProgress.textContent = `${safe}%`;
};

const deriveAesKey = async (code) => {
  const encoder = new TextEncoder();
  const hash = await crypto.subtle.digest('SHA-256', encoder.encode(code));
  return crypto.subtle.importKey('raw', hash, { name: 'AES-GCM' }, false, ['decrypt']);
};

const decryptFile = async (encryptedBuffer, ivArray, code) => {
  const key = await deriveAesKey(code);
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(ivArray) }, key, encryptedBuffer);
};

const downloadBlob = (blob, fileName) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
};

const initializePeer = () => {
  peerConnection = new RTCPeerConnection({
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
  });

  peerConnection.ondatachannel = (event) => {
    const channel = event.channel;

    channel.onmessage = async (messageEvent) => {
      if (typeof messageEvent.data === 'string') {
        const packet = JSON.parse(messageEvent.data);
        if (packet.kind === 'meta') {
          meta = packet;
          expectedSize = packet.encryptedSize;
          receivedSize = 0;
          chunks = [];
          receiverFileMeta.textContent = `Incoming: ${packet.fileName} (${(packet.fileSize / 1024 / 1024).toFixed(2)} MB)`;
          receiverStatus.textContent = 'Receiving encrypted data...';
        }

        if (packet.kind === 'end') {
          const encryptedBlob = new Blob(chunks);
          const encryptedBuffer = await encryptedBlob.arrayBuffer();
          receiverStatus.textContent = 'Decrypting (AES-256)...';
          const plainBuffer = await decryptFile(encryptedBuffer, meta.iv, activeCode);
          const outputBlob = new Blob([plainBuffer], { type: meta.fileType || 'application/octet-stream' });
          downloadBlob(outputBlob, meta.fileName);
          receiverStatus.textContent = 'File received and decrypted successfully';
          await api(`/api/files/session/${activeCode}/complete`, {
            method: 'PATCH',
            headers: { 'X-Session-Token': receiverSessionToken },
            body: JSON.stringify({ status: 'completed' })
          });
        }
        return;
      }

      chunks.push(messageEvent.data);
      receivedSize += messageEvent.data.byteLength;
      const pct = (receivedSize / expectedSize) * 100;
      updateProgress(pct);
    };
  };

  peerConnection.onicecandidate = (event) => {
    if (event.candidate) {
      socket.emit('webrtc-ice-candidate', { code: activeCode, candidate: event.candidate });
    }
  };
};

socket.on('webrtc-offer', async ({ offer }) => {
  receiverStatus.textContent = 'Offer received. Connecting...';
  await peerConnection.setRemoteDescription(offer);
  const answer = await peerConnection.createAnswer();
  await peerConnection.setLocalDescription(answer);
  socket.emit('webrtc-answer', { code: activeCode, answer });
});

socket.on('webrtc-ice-candidate', async ({ candidate }) => {
  if (candidate) {
    await peerConnection.addIceCandidate(candidate);
  }
});

socket.on('transfer-progress', ({ progress }) => updateProgress(progress));
socket.on('transfer-complete', () => {
  receiverStatus.textContent = 'Transfer finalized. Session deleted.';
});

const connect = async (code) => {
  try {
    receiverStatus.textContent = 'Validating code...';
    const parsed = extractCodeAndToken(code, receiverSessionToken);
    activeCode = parsed.code;
    receiverSessionToken = parsed.token;

    codeInput.value = activeCode;

    if (!activeCode) {
      showToast('Please enter a valid code');
      receiverStatus.textContent = 'Enter a code to connect';
      return;
    }

    const params = receiverSessionToken ? `?t=${encodeURIComponent(receiverSessionToken)}` : '';
    const response = await api(`/api/files/session/${activeCode}${params}`);
    
    if (!response.success || !response.session) {
      throw new Error('Invalid session response');
    }

    initializePeer();
    socket.emit('join-transfer-session', { code: activeCode, role: 'receiver', token: receiverSessionToken });
    receiverStatus.textContent = 'Connected. Waiting for sender...';
  } catch (error) {
    console.error('Connection error:', error);
    receiverStatus.textContent = `Error: ${error.message}`;
    showToast(`Connection failed: ${error.message}`);
  }
};

receiveForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    await connect(codeInput.value);
  } catch (error) {
    showToast(error.message);
  }
});

scanQrBtn?.addEventListener('click', () => {
  startQrScanner();
});

stopScanQrBtn?.addEventListener('click', () => {
  stopQrScanner();
  receiverStatus.textContent = 'QR scan stopped';
});

window.addEventListener('beforeunload', () => {
  stopQrScanner();
});

if (activeCode) {
  connect(activeCode).catch(() => {
    receiverStatus.textContent = 'Invalid or expired code';
  });
}
