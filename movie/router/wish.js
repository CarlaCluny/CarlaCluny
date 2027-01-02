/** 后台「求片」 */
const express = require('express');
const { authenticateAdmin } = require('../middleware/adminAuth');
const wish = require('../utils/wish');

const router = express.Router();
router.use(authenticateAdmin);
router.get('/', wish.list);
router.put('/:id(\\d+)', wish.mark);
router.delete('/:id(\\d+)', wish.remove);

module.exports = router;
