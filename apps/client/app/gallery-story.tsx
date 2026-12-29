import type { StoryGalleryScreen as StoryGalleryScreenComponent } from '../features/gallery/story-gallery-screen';
import { NotFoundScreen } from '../features/not-found/not-found-screen';

/**
 * The reader of a Scroll over its test stories, with no backend. Like the other galleries it exists only in builds made with
 * `EXPO_PUBLIC_KS_GALLERY=1`: a production build inlines the variable, so Metro drops the branch with its `require`.
 */
type GalleryModule = { StoryGalleryScreen: typeof StoryGalleryScreenComponent };

const StoryGalleryScreen: typeof StoryGalleryScreenComponent | null =
  process.env.EXPO_PUBLIC_KS_GALLERY === '1'
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports -- a conditional require is what lets the bundler drop the gallery from production builds
      (require('../features/gallery/story-gallery-screen') as GalleryModule).StoryGalleryScreen
    : null;

export default function StoryGallery() {
  return StoryGalleryScreen === null ? <NotFoundScreen /> : <StoryGalleryScreen />;
}
