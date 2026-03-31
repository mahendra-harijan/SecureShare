const express = require('express');
const {
	createRoom,
	listRooms,
	joinRoom,
	getRoomMessages,
	inviteToRoom,
	listMyInvites,
	respondToInvite,
	deleteRoom,
	leaveRoom
} = require('../controllers/roomController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);
router.get('/', listRooms);
router.post('/', createRoom);
router.get('/invites/me', listMyInvites);
router.post('/invites/:inviteId/respond', respondToInvite);
router.post('/:roomId/join', joinRoom);
router.post('/:roomId/leave', leaveRoom);
router.delete('/:roomId', deleteRoom);
router.post('/:roomId/invite', inviteToRoom);
router.get('/:roomId/messages', getRoomMessages);

module.exports = router;
