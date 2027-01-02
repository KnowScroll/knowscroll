---
name: remove-a-switch
description: Take the feature control switch off a KnowScroll feature that everybody has for good, so that only the feature stays. Use when the owner says a feature stays for everybody.
---

# Remove a switch

The switch goes, the feature stays. Work through "Remove a switch" in [feature control](../../../docs/v2/engineering/feature-control.md) in its order. These points are easy to miss:

1. Before the first change, `operator access report` must say "everybody" on every world. If it does not, stop and ask the owner.
2. Take the name out of `packages/contracts/src/access.ts` first. The compiler then shows most places. It does not show all of them: afterwards `git grep -iw <name>` and look at every line that is left.
3. Keep the code behind each question and remove only the question. A screen, a route or a job that disappears with it is a mistake.
4. Remove the tests of the switch. A test of the feature that only set the switch on loses that line and stays.
5. Before the pull request, run the app as a new account: everything of the feature is there, and nowhere stands "coming soon".

Done when the name is gone from the contracts, no test was lost that guards the feature itself, and a person notices nothing.
