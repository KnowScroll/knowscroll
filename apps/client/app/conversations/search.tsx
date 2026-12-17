import { useLocalSearchParams } from 'expo-router';
import { SearchScreen } from '../../features/talk-search/search-screen';

/** `/conversations/search`, and `?in=<chat or thread>` for one of them. */
export default function Search() {
  const { in: within } = useLocalSearchParams<{ in?: string }>();
  return <SearchScreen within={within} />;
}
