/**
 * Geometry for the Quick Add bottom sheet (#1055).
 *
 * The sheet is content-sized and may grow to the whole available window — there is no
 * fraction cap. Its containing box carries the safe-area padding and, on Android, the
 * keyboard padding, so the sheet's `maxHeight: '100%'` always stays inside the screen.
 */

/** Space under the last field, on top of the bottom safe-area inset. */
export const SHEET_CONTENT_BOTTOM_PADDING = 44;

/** Space under the last field so it clears the home indicator and keeps breathing room. */
export function sheetContentBottomPadding(insets: { bottom: number }): number {
  return SHEET_CONTENT_BOTTOM_PADDING + insets.bottom;
}
