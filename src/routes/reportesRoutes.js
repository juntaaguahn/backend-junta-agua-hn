import { Router } from 'express';
import {
  reporteRecaudo,
  reporteMorosidad,
  reporteAbonado,
  reporteResumen,
} from '../controllers/reportesController.js';
import { authRequired } from '../middleware/auth.js';

const router = Router();
router.use(authRequired);

router.get('/recaudo', reporteRecaudo);
router.get('/morosidad', reporteMorosidad);
router.get('/resumen', reporteResumen);
router.get('/abonado/:id', reporteAbonado);

export default router;
