import {
  SHEET_CONTENT_BOTTOM_PADDING,
  sheetContentBottomPadding,
} from '../quickAddSheetLayout';

/**
 * Content padding for the Quick Add bottom sheet (#1055).
 *
 * The sheet is content-sized and may grow to the whole usable window — there is no
 * fraction cap — but the last field must stay clear of the home indicator.
 */
describe('quickAddSheetLayout', () => {
  it('keeps the content padding clear of the bottom safe area', () => {
    expect(sheetContentBottomPadding({ bottom: 0 })).toBe(SHEET_CONTENT_BOTTOM_PADDING);
    expect(sheetContentBottomPadding({ bottom: 34 })).toBe(SHEET_CONTENT_BOTTOM_PADDING + 34);
  });
});
