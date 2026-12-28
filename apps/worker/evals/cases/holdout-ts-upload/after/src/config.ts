export const config = {
  bucket: process.env.BUCKET ?? 'dev-files',
  /** Largest upload, in megabytes. */
  maxUpload: Number(process.env.MAX_UPLOAD ?? 25),
};
