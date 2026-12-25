/** Out of reach of assistive technology: what is drawn or pressed there is said by something else, or by nothing. */
export const HIDDEN = {
  'aria-hidden': true,
  importantForAccessibility: 'no-hide-descendants',
  accessibilityElementsHidden: true,
} as const;
