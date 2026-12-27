/** The parts of an AI SDK response we read; `body` is the provider's raw JSON. */
export interface RawResponse {
  modelId?: string;
  body?: unknown;
}

/** Which model answered. Gemini reports it only in the raw body (`modelVersion`). */
export function servedModel(response: RawResponse | undefined, requested: string): string {
  const version = (response?.body as { modelVersion?: unknown } | undefined)?.modelVersion;
  return (typeof version === 'string' && version) || response?.modelId || requested;
}
