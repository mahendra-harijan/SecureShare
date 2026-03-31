const http = require('http');
const { Server } = require('socket.io');
const env = require('./config/env');
const connectDB = require('./config/db');
const app = require('./app');
const socketHandlers = require('./sockets/socketHandlers');

// Create HTTP server so Socket.io can share the same port as Express.
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: env.corsOrigins,
    methods: ['GET', 'POST']
  }
});

// Expose io instance to controllers if needed.
app.set('io', io);
socketHandlers(io);

// Start API only after database connectivity is confirmed.
connectDB().then(() => {
  server.listen(env.port, () => {
    console.log(`SecureShare server running on port ${env.port}`);
  });
});
