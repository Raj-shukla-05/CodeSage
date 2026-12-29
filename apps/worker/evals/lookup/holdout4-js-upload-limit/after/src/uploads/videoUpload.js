import multer from 'multer';

const MAX_MB = 200;

/** Videos that sellers add to a product. */
export const videoUpload = multer({
  storage: multer.diskStorage({ destination: '/var/uploads' }),
  limits: { files: 1, fileSize: MAX_MB * 1024 * 1024 },
}).single('video');
