import { releaseQueuesFor } from '@knowscroll/backend/job-queues';

/**
 * Every durable queue this release declares (the backend's single list) for a world that searches the web for new research pages or not
 * (#895: only the claim of the gap loop's brief queue differs). `migrate.js` creates them and applies their policies; the API sends to
 * them; the worker consumes them through its own explicit registry.
 */
export const declaredQueuesFor = (pageSearch: boolean) => releaseQueuesFor({ pageSearch });
