import { eq } from 'drizzle-orm';
import { users } from '../../../src/shared/db/schema/index.js';
import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../../../src/app.js';
import { db } from '../../../src/shared/db/client.js';
import { registerRateLimiter } from '../../../src/shared/middleware/rate-limiters.js';

const TEST_PASSWORD = 'StrongPassword123!';

type TestRole = 'student' | 'instructor' | 'admin';

async function createTestUser(role: TestRole) {
  const email = `${role}-${randomUUID()}@example.com`;

  const registerResponse = await request(app)
    .post('/api/v1/auth/register')
    .send({
      name: 'Test User',
      email,
      password: TEST_PASSWORD,
    });

  expect(registerResponse.status).toBe(201);

  const [createdUser] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  expect(createdUser).toBeDefined();

  const userId = createdUser!.id;

  // Assign privileged roles directly for test setup.
  if (role !== 'student') {
    await db.execute(sql`
      UPDATE users
      SET role = ${role}::user_role
      WHERE email = ${email}
    `);
  }

  const loginResponse = await request(app).post('/api/v1/auth/login').send({
    email,
    password: TEST_PASSWORD,
  });

  expect(loginResponse.status).toBe(200);

  return {
    id: userId,
    email,
    token: loginResponse.body.data.accessToken as string,
  };
}

function promoteUserUrl(userId: string) {
  return `/api/v1/admin/users/${userId}/role`;
}


beforeEach(async () => {
  await registerRateLimiter.resetKey('127.0.0.1');
});

describe('PATCH /api/v1/admin/users/:userId/role', () => {
  it('should allow an admin to promote a student to instructor', async () => {
    const admin = await createTestUser('admin');
    const student = await createTestUser('student');

    const response = await request(app)
      .patch(promoteUserUrl(student.id))
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ role: 'instructor' });

    expect(response.body, JSON.stringify(response.body, null, 2)).toMatchObject(
      {
        success: true,
        data: {
          id: student.id,
          role: 'instructor',
        },
      }
    );
    expect(response.body.success).toBe(true);
    expect(response.body.data.id).toBe(student.id);
    expect(response.body.data.email).toBe(student.email);
    expect(response.body.data.role).toBe('instructor');
    expect(response.body.data.passwordHash).toBeUndefined();
  });

  it('should reject unauthenticated requests', async () => {
    const response = await request(app)
      .patch(promoteUserUrl(randomUUID()))
      .send({ role: 'instructor' });

    expect(response.status).toBe(401);
  });

  it.each(['student', 'instructor'] as const)(
    'should reject requests from a %s',
    async (role) => {
      const user = await createTestUser(role);

      const response = await request(app)
        .patch(promoteUserUrl(randomUUID()))
        .set('Authorization', `Bearer ${user.token}`)
        .send({ role: 'instructor' });

      expect(response.status).toBe(403);
    }
  );

  it('should return 404 when the target user does not exist', async () => {
    const admin = await createTestUser('admin');

    const response = await request(app)
      .patch(promoteUserUrl(randomUUID()))
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ role: 'instructor' });

    expect(response.status).toBe(404);
  });

  it('should reject a user who is already an instructor', async () => {
    const admin = await createTestUser('admin');
    const instructor = await createTestUser('instructor');

    const response = await request(app)
      .patch(promoteUserUrl(instructor.id))
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ role: 'instructor' });

    expect(response.status).toBe(409);
  });

  it('should reject promoting an admin account', async () => {
    const admin = await createTestUser('admin');
    const targetAdmin = await createTestUser('admin');

    const response = await request(app)
      .patch(promoteUserUrl(targetAdmin.id))
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ role: 'instructor' });

    expect(response.status).toBe(409);
  });

  it('should reject an invalid user ID', async () => {
    const admin = await createTestUser('admin');

    const response = await request(app)
      .patch(promoteUserUrl('invalid-user-id'))
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ role: 'instructor' });

    expect(response.status).toBe(400);
  });

  it('should reject an invalid role in the request body', async () => {
    const admin = await createTestUser('admin');
    const student = await createTestUser('student');

    const response = await request(app)
      .patch(promoteUserUrl(student.id))
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ role: 'admin' });

    expect(response.status).toBe(400);
  });
});
