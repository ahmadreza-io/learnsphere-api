import { Router } from 'express';
import { promoUserController } from '@/modules/admin/admin.controller.js';
import { authenticate } from '@/shared/middleware/authenticate.js';
import { authorizeRoles } from '@/shared/middleware/authorize.js';

export const adminRouter = Router();

adminRouter
  .route('/users/:userId/role')
  .patch(authenticate, authorizeRoles('admin'), promoUserController);
