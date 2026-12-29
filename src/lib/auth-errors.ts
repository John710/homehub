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
    case "INVITATION_EMAIL_MISMATCH":
      return t("registration.invitationEmailMismatch");
    case "REGISTRATION_CLOSED":
      return t("validation.registrationClosed");
    case "EMAIL_REQUIRED":
      return t("validation.emailRequired");
    case "NAME_REQUIRED":
      return t("validation.nameRequired");
    case "INVALID_EMAIL":
      return t("registration.invalidEmail");
    case "PASSWORD_TOO_SHORT":
      return t("validation.passwordTooShort");
    case "PASSWORD_TOO_LONG":
      return t("validation.passwordTooLong");
    case "INVALID_USERNAME":
    case "USERNAME_TOO_SHORT":
    case "USERNAME_TOO_LONG":
      return t("registration.invalidLogin");
    case "USERNAME_IS_ALREADY_TAKEN":
      return t("registration.loginTaken");
    case "INVALID_EMAIL_OR_PASSWORD":
      return t("validation.invalidCredentials");
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return t("registration.emailTaken");
    default:
      return error.message || t("common.genericError");
  }
}
