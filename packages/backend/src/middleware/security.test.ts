import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';

describe('API Rate Limiting & Admin Authentication Middleware', () => {
  it('allows /api/health without admin auth even when adminApiKey is configured', async () => {
    const app = createApp({ adminApiKey: 'test-admin-secret-key' });
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('enforces adminApiKey on administrative and sensitive routes', async () => {
    const app = createApp({ adminApiKey: 'test-admin-secret-key' });

    const missingRes = await request(app).get('/api/github/status');
    expect(missingRes.status).toBe(401);
    expect(missingRes.body.error.code).toBe('ADMIN_AUTH_REQUIRED');

    const invalidRes = await request(app)
      .get('/api/settings/security')
      .set('X-Releascope-Admin-Key', 'wrong-key');
    expect(invalidRes.status).toBe(403);
    expect(invalidRes.body.error.code).toBe('ADMIN_AUTH_INVALID');

    const validHeaderRes = await request(app)
      .get('/api/settings/security')
      .set('X-Releascope-Admin-Key', 'test-admin-secret-key');
    expect(validHeaderRes.status).toBe(200);

    const validBearerRes = await request(app)
      .get('/api/settings/notifications')
      .set('Authorization', 'Bearer test-admin-secret-key');
    expect(validBearerRes.status).toBe(200);
  });

  it('includes rate-limit headers on public API responses', async () => {
    const app = createApp();
    const res = await request(app).get('/api/demo/winter-relief');
    expect(res.status).toBe(200);
    expect(res.headers['x-ratelimit-limit']).toBe('120');
    expect(res.headers['x-ratelimit-remaining']).toBeDefined();
  });
});
