// Purpose: Maps university management URLs to their handlers.
const express = require('express');
const University = require('../models/University');
const authMiddleware = require('../middleware/authMiddleware');
const adminMiddleware = require('../middleware/adminMiddleware');
const createResourceRouter = require('./resourceRoutes');
const {
  getUniversityStructure,
  getAcademicStructure,
  replaceAcademicStructure,
} = require('../controllers/universityController');

const router = express.Router();
router.get('/:id/structure', authMiddleware, adminMiddleware, getUniversityStructure);
router.get('/:id/academic-structure', authMiddleware, adminMiddleware, getAcademicStructure);
router.put('/:id/academic-structure', authMiddleware, adminMiddleware, replaceAcademicStructure);
router.use(createResourceRouter(University));

module.exports = router;
