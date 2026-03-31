const express = require('express');
const { 
  sendRequest, 
  respondRequest, 
  listFriends, 
  getReceivedRequests, 
  getSentRequests, 
  getAcceptedFriends,
  getUserProfile 
} = require('../controllers/friendController');
const { protect } = require('../middleware/authMiddleware');
const validateRequest = require('../middleware/validateRequest');
const { sendRequestValidation, respondRequestValidation } = require('../validators/friendValidator');

const router = express.Router();

router.use(protect);
router.get('/', listFriends);
router.get('/requests/received', getReceivedRequests);
router.get('/requests/sent', getSentRequests);
router.get('/accepted', getAcceptedFriends);
router.get('/profile/:userId', getUserProfile);
router.post('/request', sendRequestValidation, validateRequest, sendRequest);
router.post('/respond', respondRequestValidation, validateRequest, respondRequest);

module.exports = router;
