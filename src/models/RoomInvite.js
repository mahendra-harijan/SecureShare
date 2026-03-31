const mongoose = require('mongoose');

const roomInviteSchema = new mongoose.Schema(
  {
    room: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', required: true },
    inviter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    invitee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ['pending', 'accepted', 'rejected'], default: 'pending' }
  },
  { timestamps: true }
);

roomInviteSchema.index({ room: 1, invitee: 1 }, { unique: true });

module.exports = mongoose.model('RoomInvite', roomInviteSchema);
