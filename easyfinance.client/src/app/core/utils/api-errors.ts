import { ApiErrorResponse } from '../models/error';

/**
 * Whether the server refused an upload because the file's *content* did not match what the
 * client declared. The backend keys every content rejection to `contentType` — a mismatch
 * between the declared and detected type, or content matching no supported type at all.
 *
 * A retry of the same file would fail identically, so upload surfaces should explain the
 * problem instead of suggesting the user try again.
 */
export function isAttachmentContentRejection(error: ApiErrorResponse | null | undefined): boolean {
  const messages = error?.errors?.['contentType'];

  return Array.isArray(messages) && messages.length > 0;
}

/** Returns the first backend error message so a failed action can show it as a snackbar. */
export function getFirstApiError(error: ApiErrorResponse | null | undefined): string | null {
  const errors = error?.errors;

  if (!errors) {
    return null;
  }

  for (const messages of Object.values(errors)) {
    if (Array.isArray(messages) && messages.length > 0 && messages[0]) {
      return messages[0];
    }
  }

  return null;
}
