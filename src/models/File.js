const mongoose = require('mongoose');

const fileSchema = new mongoose.Schema(
  {
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    receiver: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    room: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', default: null },
    fileName: { type: String, required: true },
    fileSize: { type: Number, required: true },
    mimeType: { type: String, default: 'application/octet-stream' },
    transferCode: { type: String, required: true },
    storagePath: { type: String, default: null },
    downloadToken: { type: String, default: null, index: true },
    sharedVia: { type: String, enum: ['session', 'room-upload'], default: 'session' },
    status: { type: String, enum: ['created', 'scanned', 'transferring', 'completed', 'rejected'], default: 'created' },
    malwareResult: {
      clean: { type: Boolean, default: true },
      reason: { type: String, default: '' }
    },
    completedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

module.exports = mongoose.model('File', fileSchema);
