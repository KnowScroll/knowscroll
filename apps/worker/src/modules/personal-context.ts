import { READ_CURRENT_PLAN } from '@knowscroll/backend/modules/planner';
import type { Provider } from '@nestjs/common';
import { personalContextProviders } from '@knowscroll/backend/modules/personal-context/nest-providers';

export const personalContextWiring: Provider[] = [
  // Same required PC-owned Composer adapter as the API; no legacy prepared-input binding.
  ...personalContextProviders({ readCurrentPlan: READ_CURRENT_PLAN }),
];
