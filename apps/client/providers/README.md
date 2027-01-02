# App-wide providers

The root layout mounts display and device choices, then the account scope. Start with
[account-scope.tsx](account-scope.tsx): it constructs the manager, starts it in an effect, observes
its state and disposes it on cleanup. The signed-in subtree is keyed by the actual scope so
an account or epoch change cannot retain another scope's cached state or controllers.

[account-access.tsx](account-access.tsx) sits inside the account scope and is the one place that reads `GET /v1/account/access`
(D-522): whether the person is an admin, and which features they have. The answer is `unknown`, `known` or `failed`. A feature
the server's answer does not name is on; no answer is never on. The last answer is kept for the account on the device, with every
feature this version of the app knows, and goes with the account's data; a feature that is missing there is new to the app and hidden until the
server answers. A second copy serves a start at which not even the session can be read. It names its account and is used only while that is the
account this device last showed (`manager.lastAccountId()`). Both are an extra: a device with no room for them loses no answer. Without a copy
only Explore and Keep are there, and the session is asked for again on a reconnect, when the app comes to the front, and every 30 s. A read that fails later changes nothing: what is open stays open, and only an answer changes what is there.
It asks again when the app comes to the front, on a reconnect and when the server says that the access changed (a resync of the socket), not at a
change of the universe such as a Save. Behind another app or in a hidden tab it asks nothing. Screens do not ask it: see
[features/access](../features/README.md#what-each-person-has).

[made-to-order.tsx](made-to-order.tsx) is not mounted at the root: its `useMadeToOrderState()` hook reads `GET /v1/account/features` for the signed-in scope the first time a screen that can show a way into
the Scrolls made to order ("You asked", "What if", "Another perspective") asks, and answers `on`, `off` or `unknown` (D-436). Only `on` shows a way in; a failed read, an old API, being signed out and no scope or query client at all are `off`. The app has no switch of its own.

[device-preferences.tsx](device-preferences.tsx) sits above that scope. It applies motion, text,
Appearance (Light or Dark, #666) and playback choices immediately and keeps them on the device.
`PreferredAppearance` names the web page's appearance (`platform/appearance-page`) and gives Talk
its theme; a value stored before Appearance carries its Talk choice over (Paper → Light, dark sky →
Dark) and is rewritten once without `talkTheme`. System reduced motion
cannot be overridden toward more motion. A preference is not permission to record personal data.

The recording provider integration uses foreground/focus events to invalidate policy and obtain
a fresh read before collection resumes. It does not infer current policy from an old command ACK.
For example, coming back online can refresh authority; it must not automatically resend an unknown
opposite recording choice.

Run `pnpm --filter @knowscroll/client exec jest --ci --runInBand providers` from the repository
root. The fixtures check remount, account/epoch fencing and subscriptions; hosted release/privacy
journeys separately exercise the API and worker. These providers authorize no server operation.
