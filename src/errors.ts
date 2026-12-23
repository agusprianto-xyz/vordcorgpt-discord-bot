export type ErrorKind = "quota" | "auth" | "rejected" | "unavailable" | "empty" | "format";

export class VordcorError extends Error {
  constructor(
    message: string,
    readonly kind: ErrorKind,
    readonly status?: number
  ) {
    super(message);
    this.name = "VordcorError";
  }
}

/** Pesan aman untuk ditampilkan ke pengguna Discord (tidak membocorkan detail internal). */
export function friendlyMessage(err: unknown): string {
  if (err instanceof VordcorError) {
    switch (err.kind) {
      case "quota":
        return "You have reached the usage limit. Please try again later.";
      case "auth":
        return "The bot is not authorized to access VordcorGPT. Please contact the administrators.";
      case "rejected":
        return `Your request could not be processed: ${err.message}`;
      case "empty":
        return "VordcorGPT returned an empty response. Please try again.";
      case "format":
        return "VordcorGPT returned an answer in an unexpected format. Please try again.";
      case "unavailable":
        return "VordcorGPT is currently unavailable. Please try again shortly.";
    }
  }
  const code = (err as { code?: unknown } | null)?.code;
  if (code === 50013) return "I am missing a permission for that, or my role is too low. Please check my role and permissions.";
  if (code === 60003) {
    return "This server requires two-factor authentication for moderation. The bot owner must enable 2FA on their Discord account.";
  }
  return "An unexpected error occurred. Please try again.";
}
