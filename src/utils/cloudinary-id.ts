/**
 * Extract a Cloudinary public id from a stored URL.
 * Handles version prefixes, folders, and query strings.
 */
export function cloudinaryPublicIdFromUrl(
  url?: string | null,
): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed.includes('res.cloudinary.com') && !trimmed.includes('/upload/')) {
    return null;
  }

  const uploadIndex = trimmed.indexOf('/upload/');
  if (uploadIndex === -1) return null;

  let rest = trimmed.slice(uploadIndex + '/upload/'.length);
  rest = rest.split('?')[0].split('#')[0];
  rest = rest.replace(/^v\d+\//, '');

  if (!rest) return null;

  try {
    rest = decodeURIComponent(rest);
  } catch {
    // keep the original path when it is not valid URI encoding
  }

  return rest.replace(/\.[a-zA-Z0-9]+$/, '') || null;
}

export function cloudinaryResourceTypeFromUrl(
  url?: string | null,
): 'image' | 'raw' | 'video' {
  if (!url) return 'image';
  if (url.includes('/raw/upload/')) return 'raw';
  if (url.includes('/video/upload/')) return 'video';
  return 'image';
}
