import { useLocalSearchParams } from 'expo-router';
import { NewChatScreen } from '../../features/conversations/new-chat-screen';

/** `/conversations/new?to=<person>`: writing to a friend before there is a chat. */
export default function NewConversation() {
  const { to } = useLocalSearchParams<{ to?: string }>();
  return <NewChatScreen to={to ?? ''} />;
}
