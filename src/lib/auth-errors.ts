/**
 * HomeHub — turning a better-auth error into a translated message.
 *
 * Our registration gate errors carry stable codes (lib/auth.ts); the built-in
 * better-auth ones are mapped where a translation exists. Anything else keeps
 * the library's own message, so a new upstream error still reaches the reader.
 */

type Translator = (key: string, values?: Record<string, string | number>) => string;

export function authErrorMessage(
  error: { code?: string; message?: string },
  t: Translator,
): string {
  switch (error.code) {
    case "INVALID_INVITE_CODE":
      return t("validation.invalidInviteCode");
    case "REGISTRATION_CLOSED":
      return t("validation.registrationClosed");
    case "EMAIL_REQUIRED":
      return t("validation.emailRequired");
    case "INVALID_EMAIL_OR_PASSWORD":
      return t("validation.invalidCredentials");
    case "USER_ALREADY_EXISTS":
      return t("validation.userExists");
    default:
      return error.message || t("common.genericError");
  }
}
