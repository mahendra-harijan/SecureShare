const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema(
  {
    room: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', required: true },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    content: { type: String, required: true, trim: true },
    kind: { type: String, enum: ['text', 'system', 'file'], default: 'text' }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Message', messageSchema);
