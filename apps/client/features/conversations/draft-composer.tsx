import type { ComponentProps } from 'react';
import type { AccountScope } from '@knowscroll/client-core';
import { Composer } from './composer';
import { useDraft } from './use-draft';

type BoxProps = Omit<ComponentProps<typeof Composer>, 'value' | 'onChange'> & {
  /** Told of each change once it is kept. */
  readonly onWrite?: (text: string) => void;
};

/**
 * The message box over a kept draft. A chat screen must not hold the draft itself: then every keystroke would draw every
 * message again. So the component that calls the draft's hook is the one right around this box. Sending empties the draft
 * before the screen is told.
 */
export function KeptComposer({
  draft: [value, keep],
  onWrite,
  onSend,
  ...box
}: BoxProps & { readonly draft: readonly [string, (text: string) => void] }) {
  return (
    <Composer
      {...box}
      value={value}
      onChange={(text) => {
        keep(text);
        onWrite?.(text);
      }}
      onSend={(text) => {
        keep('');
        onSend(text);
      }}
    />
  );
}

/** The message box of one chat or thread of Talk, with its unsent words (`useDraft`). */
export function DraftComposer({
  scope,
  draftKey,
  ...box
}: BoxProps & { readonly scope: AccountScope; readonly draftKey: string }) {
  return <KeptComposer draft={useDraft(scope, draftKey)} {...box} />;
}
