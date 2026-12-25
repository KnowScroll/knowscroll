import { readNoticeSubjects } from '@knowscroll/backend/modules/rooms/nest-providers';
import { noticesProviders } from '@knowscroll/backend/modules/notices/nest-providers';
import { READ_NOTICE_SUBJECTS } from '@knowscroll/backend/modules/notices';
import type { Provider } from '@nestjs/common';
import { WITH_PERSONAL_SCOPE } from '../tokens.js';

export const noticeWiring: Provider[] = [
  // A scene's last line asks a person in by name and leaves them a notice: the worker records it through the same notices as the API.
  { provide: READ_NOTICE_SUBJECTS, useValue: readNoticeSubjects },
  ...noticesProviders({ withPersonalScope: WITH_PERSONAL_SCOPE }),
];
