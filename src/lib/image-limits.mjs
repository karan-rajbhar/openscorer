/**
 * How large a picture may be, for the upload checks (`image-upload.ts`) and
 * the image service (`next.config.mjs`). Kept out of the config file so
 * tests can import it: see `next-rewrites.mjs`.
 */

/**
 * The longest side of a picture, in pixels. The browser sends 1600 at most
 * (`image-resize.ts`) and a phone's camera makes about 4000. It takes the
 * same memory to open a picture however small its file is: about 130 MB at
 * this size, and a server has 512.
 */
export const MAX_IMAGE_SIDE_PX = 4096;

/** The pixels of the largest picture the image service opens. */
export const MAX_IMAGE_PIXELS = MAX_IMAGE_SIDE_PX ** 2;
