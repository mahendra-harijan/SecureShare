const crypto = require('crypto');
const asyncHandler = require('../utils/asyncHandler');
const Room = require('../models/Room');
const Message = require('../models/Message');
const Friend = require('../models/Friend');
const RoomInvite = require('../models/RoomInvite');

const areFriends = async (userId, targetUserId) => {
  const friendship = await Friend.findOne({
    status: 'accepted',
    $or: [
      { requester: userId, recipient: targetUserId },
      { requester: targetUserId, recipient: userId }
    ]
  }).select('_id');

  return Boolean(friendship);
};

const createRoom = asyncHandler(async (req, res) => {
  const { name, isPrivate = true } = req.body;
  const code = crypto.randomUUID().split('-')[0].toUpperCase();

  const room = await Room.create({
    name,
    code,
    owner: req.user._id,
    members: [req.user._id],
    isPrivate
  });

  res.status(201).json({ success: true, room });
});

const listRooms = asyncHandler(async (req, res) => {
  const acceptedInvites = await RoomInvite.find({ invitee: req.user._id, status: 'accepted' }).select('room');
  const acceptedRoomIds = acceptedInvites.map((invite) => invite.room);

  const rooms = await Room.find({
    $or: [
      { owner: req.user._id },
      { _id: { $in: acceptedRoomIds }, members: req.user._id }
    ]
  })
    .populate('owner', 'name email')
    .sort({ createdAt: -1 });

  res.json({ success: true, rooms });
});

const joinRoom = asyncHandler(async (req, res) => {
  const room = await Room.findById(req.params.roomId);
  if (!room) {
    return res.status(404).json({ success: false, message: 'Room not found' });
  }

  if (!room.members.find((member) => member.toString() === req.user._id.toString())) {
    return res.status(403).json({ success: false, message: 'You are not a member of this room' });
  }

  res.json({ success: true, room });
});

const getRoomMessages = asyncHandler(async (req, res) => {
  const room = await Room.findById(req.params.roomId).select('members');
  if (!room) {
    return res.status(404).json({ success: false, message: 'Room not found' });
  }

  if (!room.members.find((member) => member.toString() === req.user._id.toString())) {
    return res.status(403).json({ success: false, message: 'You are not a member of this room' });
  }

  const messages = await Message.find({ room: req.params.roomId })
    .populate('sender', 'name email')
    .sort({ createdAt: 1 })
    .limit(200);

  res.json({ success: true, messages });
});

const inviteToRoom = asyncHandler(async (req, res) => {
  const { inviteeId } = req.body;
  const room = await Room.findById(req.params.roomId);

  if (!room) {
    return res.status(404).json({ success: false, message: 'Room not found' });
  }

  if (room.owner.toString() !== req.user._id.toString()) {
    return res.status(403).json({ success: false, message: 'Only room creator can invite users' });
  }

  if (!inviteeId || inviteeId.toString() === req.user._id.toString()) {
    return res.status(400).json({ success: false, message: 'Invalid invitee' });
  }

  if (room.members.find((member) => member.toString() === inviteeId.toString())) {
    return res.status(409).json({ success: false, message: 'User is already a room member' });
  }

  const canInvite = await areFriends(req.user._id, inviteeId);
  if (!canInvite) {
    return res.status(403).json({ success: false, message: 'You can invite accepted friends only' });
  }

  const existingInvite = await RoomInvite.findOne({ room: room._id, invitee: inviteeId });
  if (existingInvite) {
    if (existingInvite.status === 'pending') {
      return res.status(409).json({ success: false, message: 'Invite already pending for this user' });
    }

    existingInvite.status = 'pending';
    existingInvite.inviter = req.user._id;
    await existingInvite.save();
    return res.json({ success: true, invite: existingInvite, message: 'Invite re-sent' });
  }

  const invite = await RoomInvite.create({
    room: room._id,
    inviter: req.user._id,
    invitee: inviteeId,
    status: 'pending'
  });

  res.status(201).json({ success: true, invite });
});

const listMyInvites = asyncHandler(async (req, res) => {
  const invites = await RoomInvite.find({ invitee: req.user._id, status: 'pending' })
    .populate('room', 'name code')
    .populate('inviter', 'name email')
    .sort({ createdAt: -1 });

  res.json({ success: true, invites });
});

const respondToInvite = asyncHandler(async (req, res) => {
  const { action } = req.body;
  const invite = await RoomInvite.findById(req.params.inviteId).populate('room');

  if (!invite) {
    return res.status(404).json({ success: false, message: 'Invite not found' });
  }

  if (invite.invitee.toString() !== req.user._id.toString()) {
    return res.status(403).json({ success: false, message: 'Forbidden' });
  }

  if (invite.status !== 'pending') {
    return res.status(409).json({ success: false, message: 'Invite already handled' });
  }

  if (action === 'accept') {
    invite.status = 'accepted';
    await invite.save();

    const room = await Room.findById(invite.room._id);
    if (room && !room.members.find((member) => member.toString() === req.user._id.toString())) {
      room.members.push(req.user._id);
      await room.save();
    }

    return res.json({ success: true, invite, message: 'Joined room successfully' });
  }

  invite.status = 'rejected';
  await invite.save();
  res.json({ success: true, invite, message: 'Invite rejected' });
});

const deleteRoom = asyncHandler(async (req, res) => {
  const room = await Room.findById(req.params.roomId);
  if (!room) {
    return res.status(404).json({ success: false, message: 'Room not found' });
  }

  if (room.owner.toString() !== req.user._id.toString()) {
    return res.status(403).json({ success: false, message: 'Only room creator can delete this group' });
  }

  await Promise.all([
    RoomInvite.deleteMany({ room: room._id }),
    Message.deleteMany({ room: room._id }),
    Room.deleteOne({ _id: room._id })
  ]);

  res.json({ success: true, message: 'Group deleted successfully' });
});

const leaveRoom = asyncHandler(async (req, res) => {
  const room = await Room.findById(req.params.roomId);
  if (!room) {
    return res.status(404).json({ success: false, message: 'Room not found' });
  }

  if (room.owner.toString() === req.user._id.toString()) {
    return res.status(400).json({ success: false, message: 'Group creator cannot leave. Delete group instead.' });
  }

  room.members = room.members.filter((member) => member.toString() !== req.user._id.toString());
  await room.save();

  await RoomInvite.findOneAndUpdate(
    { room: room._id, invitee: req.user._id, status: 'accepted' },
    { status: 'rejected' }
  );

  res.json({ success: true, message: 'Left group successfully' });
});

module.exports = {
  createRoom,
  listRooms,
  joinRoom,
  getRoomMessages,
  inviteToRoom,
  listMyInvites,
  respondToInvite,
  deleteRoom,
  leaveRoom
};
