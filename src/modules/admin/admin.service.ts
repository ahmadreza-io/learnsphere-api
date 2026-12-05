import { eq } from 'drizzle-orm';
import { db } from '@/shared/db/client.js';
import { users } from '@/shared/db/schema/index.js';

import { ConflictError, NotFoundError } from '@/shared/errors/app.error.js';

import type { PromoUserInput } from '@/modules/admin/admin.schema.js';

export const adminService = {
  async promoUser(userId: string, input: PromoUserInput) {
    return db.transaction(async (tx) => {
      const [existingUser] = await tx
        .select({ id: users.id, role: users.role })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1)
        .for('share');

      if (!existingUser) {
        throw new NotFoundError('User not found');
      }

      if (existingUser.role === 'instructor') {
        throw new ConflictError('User is already an instructor');
      }

      if (existingUser.role === 'admin') {
        throw new ConflictError(
          'Admin accounts cannot be promoted to instructo'
        );
      }

      const [updatedUser] = await tx
        .update(users)
        .set({ role: 'instructor', updatedAt: new Date() })
        .where(eq(users.id, userId))
        .returning({
          id: users.id,
          name: users.name,
          email: users.email,
          role: users.role,
          createdAt: users.createdAt,
          updatedAt: users.updatedAt,
        });

      if (!updatedUser) {
        throw new ConflictError('User role could not be updated');
      }

      return updatedUser;
    });
  },
};

