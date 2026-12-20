import { by, element, waitFor } from 'detox';

const GATE_SKIP = 'NotificationsActivationSkip';

/**
 * How long to wait for the prompt, per button.
 *
 * The gate is shown by the screen that is *already* up (it is mounted by `MainNavigator`,
 * not navigated to), so it lands a frame or two after the app does. An immediate check
 * sampled the tree before it arrived, decided "nothing to dismiss", and left the card over
 * the tab bar — `signOutThroughProfile` then waited for `tab-profile` behind it and timed out
 * on the Overview screen that was showing the whole time. So this waits, briefly.
 */
const PROMPT_TIMEOUT_MS = 5000;

/**
 * Continues past the post-login notification gate if it is showing.
 *
 * The gate appears on every login while the phone cannot deliver notifications, after the
 * biometric gate. The specs launch with the OS permission denied, so it is shown each
 * session; skipping it keeps it from covering the tab bar the next assertion needs.
 *
 * A gate that is not there is not an error — the device may already be active or the
 * session may have been granted a previous skip — hence the bounded wait.
 */
export async function dismissNotificationGate() {
  if (await appears(GATE_SKIP, PROMPT_TIMEOUT_MS)) {
    await element(by.id(GATE_SKIP)).tap();
    return true;
  }
  return false;
}

/**
 * `true` when the element becomes visible within `timeout`; never throws.
 *
 * `waitFor` polls and `expect` samples once — anything that arrives after a screen is shown
 * needs the polling form.
 */
async function appears(testID, timeout) {
  try {
    await waitFor(element(by.id(testID))).toBeVisible().withTimeout(timeout);
    return true;
  } catch {
    return false;
  }
}
