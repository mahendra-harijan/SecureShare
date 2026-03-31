const asyncHandler = require('../utils/asyncHandler');
const Friend = require('../models/Friend');
const User = require('../models/User');

const sendRequest = asyncHandler(async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();

  if (!email) {
    return res.status(400).json({ success: false, message: 'Email is required' });
  }

  const recipient = await User.findOne({ email });

  if (!recipient) {
    return res.status(404).json({ success: false, message: 'User not found' });
  }

  if (recipient._id.toString() === req.user._id.toString()) {
    return res.status(400).json({ success: false, message: 'You cannot add yourself' });
  }

  const existing = await Friend.findOne({
    $or: [
      { requester: req.user._id, recipient: recipient._id },
      { requester: recipient._id, recipient: req.user._id }
    ]
  });

  if (existing) {
    if (existing.status === 'accepted') {
      return res.status(409).json({ success: false, message: 'You are already friends' });
    }

    if (existing.status === 'pending') {
      if (existing.requester.toString() === req.user._id.toString()) {
        return res.status(409).json({ success: false, message: 'Friend request already sent' });
      }
      return res.status(409).json({ success: false, message: 'This user already sent you a request. Please accept it from Received Requests.' });
    }

    existing.requester = req.user._id;
    existing.recipient = recipient._id;
    existing.status = 'pending';
    await existing.save();
    return res.status(200).json({ success: true, request: existing, message: 'Friend request sent' });
  }

  const request = await Friend.create({ requester: req.user._id, recipient: recipient._id, status: 'pending' });
  res.status(201).json({ success: true, request, message: 'Friend request sent' });
});

const respondRequest = asyncHandler(async (req, res) => {
  const { requestId, action } = req.body;

  if (!requestId) {
    return res.status(400).json({ success: false, message: 'requestId is required' });
  }

  if (!['accept', 'reject'].includes(action)) {
    return res.status(400).json({ success: false, message: "action must be 'accept' or 'reject'" });
  }

  const request = await Friend.findById(requestId);

  if (!request) {
    return res.status(404).json({ success: false, message: 'Request not found' });
  }

  if (request.recipient.toString() !== req.user._id.toString()) {
    return res.status(403).json({ success: false, message: 'Forbidden' });
  }

  request.status = action === 'accept' ? 'accepted' : 'rejected';
  await request.save();

  res.json({ success: true, request });
});

// Get received friend requests (incoming)
const getReceivedRequests = asyncHandler(async (req, res) => {
  const requests = await Friend.find({
    recipient: req.user._id,
    status: 'pending'
  })
    .populate('requester', 'name email _id')
    .sort({ createdAt: -1 });

  res.json({ success: true, requests });
});

// Get sent friend requests (outgoing)
const getSentRequests = asyncHandler(async (req, res) => {
  const requests = await Friend.find({
    requester: req.user._id,
    status: 'pending'
  })
    .populate('recipient', 'name email _id')
    .sort({ createdAt: -1 });

  res.json({ success: true, requests });
});

// Get accepted friends
const getAcceptedFriends = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const requests = await Friend.find({
    $or: [
      { requester: userId, status: 'accepted' },
      { recipient: userId, status: 'accepted' }
    ]
  })
    .populate('requester', 'name email _id')
    .populate('recipient', 'name email _id')
    .sort({ updatedAt: -1 });

  const friends = requests.map(friendship => {
    const friend = friendship.requester._id.toString() === userId.toString() ? friendship.recipient : friendship.requester;
    return { ...friend.toObject(), requestId: friendship._id };
  });

  res.json({ success: true, friends });
});

// Get user public profile
const getUserProfile = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  const user = await User.findById(userId).select('name email _id');

  if (!user) {
    return res.status(404).json({ success: false, message: 'User not found' });
  }

  // Check if already friends
  const friendship = await Friend.findOne({
    $or: [
      { requester: req.user._id, recipient: userId, status: 'accepted' },
      { requester: userId, recipient: req.user._id, status: 'accepted' }
    ]
  });

  // Check if request exists
  const request = await Friend.findOne({
    requester: req.user._id,
    recipient: userId,
    status: 'pending'
  });

  res.json({
    success: true,
    user,
    isFriend: !!friendship,
    requestPending: !!request
  });
});

// Get all friends list
const listFriends = asyncHandler(async (req, res) => {
  const requests = await Friend.find({
    $or: [{ requester: req.user._id }, { recipient: req.user._id }]
  })
    .populate('requester', 'name email _id')
    .populate('recipient', 'name email _id')
    .sort({ updatedAt: -1 });

  res.json({ success: true, requests });
});

module.exports = {
  sendRequest,
  respondRequest,
  listFriends,
  getReceivedRequests,
  getSentRequests,
  getAcceptedFriends,
  getUserProfile
};
