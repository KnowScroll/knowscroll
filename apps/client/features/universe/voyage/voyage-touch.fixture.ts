import type { createVoyageController } from './voyage-controller';

/** A finger as React Native reports it. */
export type Touch = { readonly id: number; readonly x: number; readonly y: number };
export function touchEvent(down: readonly Touch[], time: number) {
  const touchBank: object[] = [];
  for (const touch of down)
    touchBank[touch.id] = {
      touchActive: true,
      startPageX: touch.x,
      startPageY: touch.y,
      startTimeStamp: time,
      currentPageX: touch.x,
      currentPageY: touch.y,
      currentTimeStamp: time,
      previousPageX: touch.x,
      previousPageY: touch.y,
      previousTimeStamp: time,
    };
  return {
    nativeEvent: {
      touches: down.map((touch) => ({ identifier: String(touch.id), pageX: touch.x, pageY: touch.y })),
      changedTouches: [],
      pageX: down[0]?.x ?? 0,
      pageY: down[0]?.y ?? 0,
    },
    touchHistory: {
      touchBank,
      numberActiveTouches: down.length,
      indexOfSingleActiveTouch: down.length === 1 ? down[0]!.id : -1,
      mostRecentTimeStamp: time,
    },
  } as never;
}

/** Drives a controller's responder with fingers, as the stage's panHandlers would be driven. */
export function fingersOn(controller: ReturnType<typeof createVoyageController>) {
  const handlers = controller.responder.panHandlers as unknown as Record<string, (event: unknown) => unknown>;
  let time = 0;
  let granted = false;
  return (phase: 'start' | 'move' | 'end', down: readonly Touch[]) => {
    time += 16;
    const event = touchEvent(down, time);
    if (phase === 'start' && !granted) {
      granted = true;
      handlers['onResponderGrant']!(event);
    } else if (phase === 'start') handlers['onResponderStart']!(event);
    else if (phase === 'move') handlers['onResponderMove']!(event);
    else {
      handlers['onResponderEnd']!(event);
      if (down.length === 0) {
        handlers['onResponderRelease']!(event);
        granted = false;
      }
    }
  };
}
