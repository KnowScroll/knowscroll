import { Redirect } from 'expo-router';

/** `/rooms` has a page only while rooms are on their way (`features/access`): with them, Talk's list is where they are. */
export default function Rooms() {
  return <Redirect href="/conversations" />;
}
