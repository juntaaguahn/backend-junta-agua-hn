import { Router } from 'express';
import { listCaja, createMovimiento, deleteMovimiento } from '../controllers/cajaController.js';
import { authRequired } from '../middleware/auth.js';

const router = Router();
router.use(authRequired);

router.get('/', listCaja);
router.post('/', createMovimiento);
router.delete('/:id', deleteMovimiento);

export default router;
