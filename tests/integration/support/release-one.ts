import { canonicalSha256 } from '@knowscroll/scroll-model';
import { RELEASE_1_PLAN } from '../../../packages/backend/src/modules/content/domain/catalogue/release-1.fixture.js';
import { seedSnapshot } from '../../../packages/backend/src/modules/content/domain/catalogue/seed.js';

/**
 * The catalogue a test database holds: release 1 as migration 0117 seeded it, from the frozen copy of the plan. A test that
 * reads the stored catalogue and needs its topics (not the plan in code, which grows ahead of `content catalogue sync`, D-481)
 * takes them from here.
 */
export const releaseOneSnapshot = () => seedSnapshot(RELEASE_1_PLAN, canonicalSha256);
