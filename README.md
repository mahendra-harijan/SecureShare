# SecureShare

SecureShare is a production-style secure peer-to-peer file transfer platform using WebRTC data channels, Socket.io signaling, Node.js/Express, MongoDB, EJS, and JWT authentication.

## Architecture

### High-level components
- **Client (EJS + Bootstrap + JS):** UI, WebRTC connection setup, encrypted file chunk send/receive, progress tracking.
- **API server (Express MVC):** Auth, transfer session APIs, room/friend/history APIs, validation, security middleware.
- **Socket signaling (Socket.io):** WebRTC offer/answer/ICE exchange, transfer lifecycle events, room chat events.
- **Database (MongoDB):** Persistent users, room/chat/friend graph, logged-in transfer history.
- **Session layer (in-memory):** Temporary guest transfer sessions auto-expire and auto-delete after completion.

### Security controls
- JWT auth with secure HTTP-only cookie support.
- AES-256 implementation in backend (`crypto` module) + AES-GCM browser encryption for transfer payload.
- Request validation via `express-validator`.
- Rate limiting + helmet headers + CORS + centralized error handling.
- Malware scanning simulation before session creation.

## Folder structure

```text
src/
  config/           # env + db config
  controllers/      # MVC controllers
  middleware/       # auth, validation, error middleware
  models/           # User, File, Room, Message, Friend
  routes/           # REST + page routes
  services/         # encryption, malware scanner, session manager
  sockets/          # Socket.io signaling and chat handlers
  public/
    css/
    js/
  views/
    partials/
    pages/
  app.js
  server.js
```

## Key features implemented
- Secure sender/receiver flow with **code + QR pairing**.
- WebRTC P2P data channel transfer with progress bars.
- Guest mode sessions without permanent file storage.
- JWT login/register/logout + dashboard.
- Transfer history for authenticated users.
- Friend request/response system.
- Room creation, room membership, persisted group chat.
- Auto-delete temporary transfer sessions after completion/expiry.

## Setup

1. Install dependencies:
   - `npm install`
2. Configure environment:
   - Copy `.env.example` to `.env`
   - Set `JWT_SECRET` to a strong value (at least 32 characters)
   - Set `APP_URL` to your app origin (example: `http://localhost:5000`)
   - Set `CORS_ORIGINS` as comma-separated trusted origins (example: `http://localhost:5000`)
3. Run in development:
   - `npm run dev`
4. Run production:
   - `npm start`

## REST API summary

- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me`
- `POST /api/auth/logout`
- `POST /api/files/session`
- `GET /api/files/session/:code`
- `PATCH /api/files/session/:code/complete`
- `DELETE /api/files/session/:code`
- `GET /api/files/history`
- `GET /api/friends`
- `POST /api/friends/request`
- `POST /api/friends/respond`
- `GET /api/rooms`
- `POST /api/rooms`
- `POST /api/rooms/:roomId/join`
- `GET /api/rooms/:roomId/messages`

## Production notes
- Put app behind HTTPS reverse proxy (Nginx/Traefik) for secure WebRTC and cookies.
- Replace simulated malware scanner with ClamAV microservice.
- Replace in-memory session store with Redis for horizontal scaling.
- Add TURN server credentials for robust cross-network NAT traversal.
