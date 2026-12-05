import type { RequestHandler } from 'express';
import { adminService } from '@/modules/admin/admin.service.js';
import {
  promoteUserSchema,
  userIdParamsSchema,
} from '@/modules/admin/admin.schema.js';
import { UnAuthorizedError } from '@/shared/errors/app.error.js';

export const promoUserController: RequestHandler = async (req, res) => {
  const { userId } = userIdParamsSchema.parse(req.params);
  const input = promoteUserSchema.parse(req.body);

  const promotedUser = await adminService.promoUser(userId, input);

  return res.status(200).json({
    success: true,
    message: 'User promoted to instructor successfully',
    data: promotedUser,
  });
};
