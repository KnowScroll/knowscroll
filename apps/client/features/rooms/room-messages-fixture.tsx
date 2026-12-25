import type { ComponentProps, ReactNode } from 'react';
import { render } from '@testing-library/react-native';
import type { RoomDiscussionController, RoomDiscussionState } from '@knowscroll/client-core';
import type { RoomMessage } from '@knowscroll/contracts';
import { DisplayProvider } from '@knowscroll/ui';
import { useFollowEnd } from '../conversations/use-follow-end';
import { RoomMessages } from './room-messages';

/** A room's discussion as the screen reads it, with these messages. */
export const discussionState = (
  messages: readonly RoomMessage[],
  patch: Partial<RoomDiscussionState> = {},
): RoomDiscussionState => ({
  phase: 'ready',
  view: undefined,
  messages,
  outgoing: [],
  hasOlder: false,
  loadingOlder: false,
  offline: false,
  asking: false,
  ...patch,
});

/** The messages with a list of their own to follow. */
function Messages(props: Omit<ComponentProps<typeof RoomMessages>, 'end'>) {
  return <RoomMessages {...props} end={useFollowEnd(String(props.state.messages.length))} />;
}

const controller = {
  loadOlder: jest.fn(),
  retry: jest.fn(),
  dismiss: jest.fn(),
  sendWithoutQuote: jest.fn(),
};

/** A room's messages in a test: every callback is a mock, and the room can be posted in. */
export async function showRoomMessages(
  messages: readonly RoomMessage[],
  {
    state,
    width = 390,
    reducedMotion = true,
    around = (node) => node,
    ...props
  }: Partial<Omit<ComponentProps<typeof RoomMessages>, 'state' | 'end'>> & {
    readonly state?: Partial<RoomDiscussionState>;
    readonly width?: number;
    readonly reducedMotion?: boolean;
    /** What the messages stand in. */
    readonly around?: (node: ReactNode) => ReactNode;
  } = {},
) {
  const calls = {
    onOpenSnippet: jest.fn(),
    onOpenTopic: jest.fn(),
    onOpenReel: jest.fn(),
    onStartThread: jest.fn(),
    onStartTopic: jest.fn(),
    onAsk: jest.fn(),
    onUseful: jest.fn(),
    onReply: jest.fn(),
    onReact: jest.fn(),
    onReport: jest.fn(),
    onRequestReel: jest.fn(),
  };
  const tree = (shown: readonly RoomMessage[], now?: Partial<RoomDiscussionState>) => (
    <DisplayProvider value={{ width, textScale: 1, reducedMotion }}>
      {around(
        <Messages
          state={discussionState(shown, { ...state, ...now })}
          controller={controller as unknown as RoomDiscussionController}
          ownPersonId={undefined}
          episodes={[]}
          series={false}
          residents={[]}
          canPost
          topics={new Map()}
          {...calls}
          {...props}
        />,
      )}
    </DisplayProvider>
  );
  for (const call of Object.values(controller)) call.mockClear();
  const view = await render(tree(messages));
  return {
    ...calls,
    controller,
    again: (shown: readonly RoomMessage[], now?: Partial<RoomDiscussionState>) => view.rerender(tree(shown, now)),
  };
}
