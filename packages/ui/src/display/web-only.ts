import type { CSSProperties, HTMLAttributes } from 'react';
import type { TextStyle, ViewProps, ViewStyle } from 'react-native';

/**
 * React Native Web takes what a browser knows and React Native does not, and React Native's types leave it out. The only way past those types
 * is here, and what goes in is checked against the browser's own types.
 */

/** A style that only a browser knows. */
export const webStyle = (style: CSSProperties): ViewStyle & TextStyle => style as object;

/** Attributes and events that only a browser knows. */
export const webProps = (props: HTMLAttributes<HTMLElement>): ViewProps => props as object;

/** The element behind a view, on the web. */
export const elementOf = (view: unknown): HTMLElement | null => (view instanceof HTMLElement ? view : null);
