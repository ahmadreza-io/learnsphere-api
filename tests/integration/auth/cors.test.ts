import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { app } from '../../../src/app.js';
import { env } from '../../../src/config/env.js';

const allowedOrigin = env.CORS_ORIGIN[0];
const disallowedOrigin = 'https://untrusted.example';

describe('CORS configuration', () => {
  it('should allow requests from configured origins', async () => {
    const response = await request(app)
      .get('/api/v1/auth/me')
      .set('Origin', allowedOrigin);

    expect(response.headers['access-control-allow-origin']).toBe(allowedOrigin);

    expect(response.headers['access-control-allow-credentials']).toBe('true');
  });

  it('should not allow unconfigured origins', async () => {
    const response = await request(app)
      .get('/api/v1/auth/me')
      .set('Origin', disallowedOrigin);

    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('should handle preflight OPTIONS requests', async () => {
    const response = await request(app)
      .options('/api/v1/auth/refresh')
      .set('Origin', allowedOrigin)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type');

    expect(response.status).toBe(204);

    expect(response.headers['access-control-allow-origin']).toBe(allowedOrigin);

    expect(response.headers['access-control-allow-credentials']).toBe('true');
  });
});
