import { ApiError, NetworkError } from "@/lib/api/apiClient";

/**
 * Turns any thrown error into a sentence a member of staff can act on.
 *
 * The rule for every string in here: say what to do next, not what failed. A
 * status code, a stack trace or the word "unauthorized" tells someone with low
 * computer literacy nothing except that they have broken something.
 */
export function explainError(err: unknown): string {
  if (err instanceof NetworkError) {
    return "Could not reach the clinic computer. Check it is switched on and that this device is on the clinic wifi, then try again.";
  }

  if (err instanceof ApiError) {
    if (err.status === 401 || err.status === 403) {
      return "You have been signed out. Please sign in again.";
    }
    if (err.status === 404) {
      return "That record could not be found. It may have been deleted.";
    }
    if (err.status === 413) {
      return "That file is too big to upload. Try a smaller one.";
    }
    if (err.status === 429) {
      return "Too many attempts. Please wait a few minutes and try again.";
    }
    if (err.status >= 500) {
      return "The clinic computer had a problem and could not save that. Please try again.";
    }
    // 4xx bodies from this API are already written as human sentences.
    return err.message;
  }

  return "Something went wrong and it was not saved. Please try again.";
}
