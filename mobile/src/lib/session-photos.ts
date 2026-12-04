export const MAX_SESSION_PHOTOS = 4;
const MAX_BYTES = 1024 * 1024;
export type PreparedPhoto = { key: string; uri: string; data: string; uploadedId?: number };

/** Traitement séquentiel pour limiter la mémoire, y compris avec des photos haute résolution. */
export async function pickSessionPhotos(remaining: number): Promise<PreparedPhoto[]> {
  try {
    const picker = await import('expo-image-picker');
    const selection = await picker.launchImageLibraryAsync({
      mediaTypes: ['images'], allowsMultipleSelection: true,
      selectionLimit: remaining, orderedSelection: true, exif: false, quality: 1,
    });
    if (selection.canceled) return [];
    const { ImageManipulator, SaveFormat } = await import('expo-image-manipulator');
    const photos: PreparedPhoto[] = [];
    for (const asset of selection.assets.slice(0, remaining)) {
      const context = ImageManipulator.manipulate(asset.uri, { maxWidth: 1600, maxHeight: 1600 });
      let rendered = await context.renderAsync();
      try {
        if (rendered.width > 1600 || rendered.height > 1600) {
          const resized = ImageManipulator.manipulate(rendered);
          resized.resize(rendered.width >= rendered.height ? { width: 1600 } : { height: 1600 });
          const next = await resized.renderAsync();
          rendered.release(); rendered = next; resized.release();
        }
        let accepted = false;
        for (const compress of [0.82, 0.7, 0.58]) {
          const image = await rendered.saveAsync({ format: SaveFormat.JPEG, compress, base64: true });
          if (image.base64 && Math.ceil(image.base64.length * 3 / 4) <= MAX_BYTES) {
            photos.push({ key: `${Date.now()}-${Math.random().toString(36).slice(2)}`, uri: image.uri, data: image.base64 });
            accepted = true; break;
          }
        }
        if (!accepted) throw new Error('photo-size');
      } finally { rendered.release(); context.release(); }
    }
    return photos;
  } catch {
    throw new Error('Impossible de préparer ces photos. Essaie avec une autre image.');
  }
}
