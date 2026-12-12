export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// Strips anything shaped like a credential before text reaches the agent or a log.
export function redact(text: string): string {
  return text.replace(/(bearer|basic|token|key|secret|password)(["':=\s]+)[^\s"',}]+/gi, "$1$2[redacted]").replace(/[A-Za-z0-9_\-.]{40,}/g, "[redacted]");
}
