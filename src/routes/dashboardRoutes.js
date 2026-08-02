import { Router } from 'express';
import { getStats } from '../controllers/dashboardController.js';
import { authRequired } from '../middleware/auth.js';

const router = Router();

router.use(authRequired);
router.get('/stats', getStats);

export default router;
