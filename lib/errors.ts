export class HttpError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function errorResponse(err: unknown): { status: number; body: { success: false; error: string; code?: string } } {
  if (err instanceof HttpError) {
    return { status: err.status, body: { success: false, error: err.message, code: err.code } };
  }
  const message = err instanceof Error ? err.message : 'Unexpected cloud error';
  return { status: 500, body: { success: false, error: message } };
}
