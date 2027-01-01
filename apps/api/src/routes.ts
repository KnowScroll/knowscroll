import { AccountController } from './http/account.controller.js';
import { AccessController } from './http/access.controller.js';
import { OperatorController } from './http/operator.controller.js';
import { ExportDownloadController } from './http/export-download.controller.js';
import { SocialController } from './http/social.controller.js';
import { VisibilityController } from './http/visibility.controller.js';
import { ConversationsController } from './http/conversations.controller.js';
import { TalkSearchController } from './http/talk-search.controller.js';
import { ThreadsController } from './http/threads.controller.js';
import { RoomsController } from './http/rooms.controller.js';
import { NoticesController } from './http/notices.controller.js';
import { MatchmakerController } from './http/matchmaker.controller.js';
import { FeedbackController } from './http/feedback.controller.js';
import { PlayController } from './http/play.controller.js';
import { ScenariosController } from './http/scenarios.controller.js';
import { ShareLandingController } from './http/share-landing.controller.js';
import { RecordingController } from './http/recording.controller.js';
import { FormationController } from './http/formation.controller.js';
import { GalaxyMomentController } from './http/galaxy-moment.controller.js';
import { KeepRemoveController } from './http/keep-remove.controller.js';
import { RegionEncounterController } from './http/region-encounter.controller.js';
import { KeepController } from './http/keep.controller.js';
import { PrivacyController } from './http/privacy.controller.js';
import { ScenesController } from './http/scenes.controller.js';
import { QuickAnswersController } from './http/quick-answers.controller.js';
import { SupplyController } from './http/supply.controller.js';
import { GeographyController } from './http/geography.controller.js';
import { MediaController } from './http/media.controller.js';
import { AuthController } from './http/auth.controller.js';
import { ExperienceController } from './http/experience.controller.js';
import { HealthController } from './http/health.controller.js';
import { ObservationsController } from './http/observations.controller.js';

/**
 * Lists every controller Nest serves; nothing is discovered by scanning. JSON operations use
 * `apiContract`. File downloads, media and the public share landing use dedicated handlers.
 * Keep those HTTP entry points when checking callers: clients can reach them without an import.
 */
export const apiControllers = [
  HealthController,
  AuthController,
  AccountController,
  AccessController,
  OperatorController,
  ExportDownloadController,
  ExperienceController,
  ObservationsController,
  RecordingController,
  MediaController,
  SupplyController,
  QuickAnswersController,
  GeographyController,
  ScenesController,
  KeepController,
  KeepRemoveController,
  PrivacyController,
  SocialController,
  VisibilityController,
  ConversationsController,
  ThreadsController,
  TalkSearchController,
  RoomsController,
  NoticesController,
  MatchmakerController,
  FeedbackController,
  PlayController,
  ScenariosController,
  ShareLandingController,
  RegionEncounterController,
  FormationController,
  GalaxyMomentController,
];
