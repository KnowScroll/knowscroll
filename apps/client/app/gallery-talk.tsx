import type { TalkGalleryScreen as TalkGalleryScreenComponent } from '../features/gallery/talk-gallery-screen';
import { NotFoundScreen } from '../features/not-found/not-found-screen';

/**
 * The developer page of Talk's pieces (D-502) exists only in builds made with `EXPO_PUBLIC_KS_GALLERY=1`, exactly like
 * `/gallery`: production builds inline the variable, so the condition is constant and Metro drops the branch with its
 * `require`.
 */
type GalleryModule = { TalkGalleryScreen: typeof TalkGalleryScreenComponent };

const TalkGalleryScreen: typeof TalkGalleryScreenComponent | null =
  process.env.EXPO_PUBLIC_KS_GALLERY === '1'
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports -- a conditional require is what lets the bundler drop the gallery from production builds
      (require('../features/gallery/talk-gallery-screen') as GalleryModule).TalkGalleryScreen
    : null;

export default function TalkGallery() {
  return TalkGalleryScreen === null ? <NotFoundScreen /> : <TalkGalleryScreen />;
}
