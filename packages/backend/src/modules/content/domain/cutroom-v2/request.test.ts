import { describe, expect, it } from 'vitest';
import { REEL_MAX_SECONDS, requestBytes } from './request.js';

const order = {
  requestText: 'How big is the Sun. A star.',
  facts: [{ id: 'c1', text: 'The Sun is a star.' }],
  research: false,
  requestId: 'ks-dev-' + 'a'.repeat(32),
};

describe('requestBytes (D-502)', () => {
  it('leaves `seconds` out and keeps max_seconds at 119, so the template sets the length', () => {
    expect(REEL_MAX_SECONDS).toBe(119);
    expect(requestBytes(order)).toBe(
      '{"request":"How big is the Sun. A star.","max_seconds":119,"request_id":"' +
        order.requestId +
        '","facts":[{"id":"c1","text":"The Sun is a star."}],"research":false}',
    );
    expect(JSON.parse(requestBytes({ ...order, research: true, template: 'breakdown-explainer' }))).toEqual({
      request: order.requestText,
      template: 'breakdown-explainer',
      max_seconds: 119,
      request_id: order.requestId,
      research: true,
    });
  });
});
