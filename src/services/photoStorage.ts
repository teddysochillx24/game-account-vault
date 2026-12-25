import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { generateId } from './cryptoService';

const PHOTOS_DIR_NAME = 'account_photos_v1';

function getPhotosDir(): Directory {
  const dir = new Directory(Paths.document, PHOTOS_DIR_NAME);
  if (!dir.exists) {
    dir.create({ idempotent: true });
  }
  return dir;
}

/**
 * Chuyển đổi tên tệp hoặc URI đã lưu sang URI hiển thị hợp lệ cho <Image source={{ uri }} />.
 * Lưu theo tên tệp tương đối giúp ảnh không bị mất đường dẫn khi iOS đổi container UUID sau cập nhật.
 */
export function resolveAccountPhotoUri(storedRef: string): string {
  if (!storedRef) return '';
  if (
    storedRef.startsWith('http://') ||
    storedRef.startsWith('https://') ||
    storedRef.startsWith('data:') ||
    storedRef.startsWith('blob:') ||
    storedRef.startsWith('file://')
  ) {
    return storedRef;
  }
  if (Platform.OS === 'web') {
    return storedRef;
  }
  return new File(Paths.document, PHOTOS_DIR_NAME, storedRef).uri;
}

/**
 * Chọn 1 hoặc nhiều ảnh từ Thư viện ảnh và sao chép vào thư mục lưu trữ bền vững của ứng dụng.
 */
export async function pickAndPersistAccountPhotos(
  maxSelection: number = 20
): Promise<string[]> {
  if (Platform.OS !== 'web') {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      throw new Error('Cần cấp quyền Thư viện ảnh để tải ảnh tài khoản lên');
    }
  }

  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: maxSelection,
    quality: 0.85,
  });

  if (picked.canceled || !picked.assets || picked.assets.length === 0) {
    return [];
  }

  if (Platform.OS === 'web') {
    return picked.assets.map((a) => a.uri).filter(Boolean);
  }

  const dir = getPhotosDir();
  const savedRefs: string[] = [];

  for (const asset of picked.assets) {
    if (!asset.uri) continue;
    try {
      const extMatch = asset.uri.match(/\.([a-zA-Z0-9]{2,5})(?:\?|$)/);
      const ext = (extMatch?.[1] || 'jpg').toLowerCase();
      const fileName = `acc_${Date.now()}_${generateId().slice(0, 8)}.${ext}`;
      const srcFile = new File(asset.uri);
      const destFile = new File(dir, fileName);
      srcFile.copy(destFile);
      savedRefs.push(fileName);
    } catch {
      // Fallback giữ URI gốc nếu copy lỗi
      savedRefs.push(asset.uri);
    }
  }

  return savedRefs;
}

/**
 * Xóa tệp ảnh cục bộ nếu là tệp do ứng dụng quản lý.
 */
export function deletePersistedAccountPhoto(storedRef: string): void {
  if (Platform.OS === 'web' || !storedRef) return;
  if (
    storedRef.startsWith('http://') ||
    storedRef.startsWith('https://') ||
    storedRef.startsWith('data:') ||
    storedRef.startsWith('file://')
  ) {
    return;
  }
  try {
    const f = new File(Paths.document, PHOTOS_DIR_NAME, storedRef);
    if (f.exists) {
      f.delete();
    }
  } catch {
    // Bỏ qua lỗi dọn tệp
  }
}

/**
 * Lưu một chuỗi ảnh Data URL (data:image/jpeg;base64,... hoặc base64 thuần) vào thư mục ảnh tài khoản bền vững.
 * Trả về tên tệp tương đối (trên iOS/Android) hoặc data URL (trên web).
 */
export async function saveBase64AccountPhoto(
  base64OrDataUrl: string,
  prefix: string = 'collage'
): Promise<string> {
  if (!base64OrDataUrl) {
    throw new Error('Dữ liệu ảnh trống');
  }
  if (Platform.OS === 'web') {
    return base64OrDataUrl.startsWith('data:')
      ? base64OrDataUrl
      : `data:image/jpeg;base64,${base64OrDataUrl}`;
  }

  let ext = 'jpg';
  let pureBase64 = base64OrDataUrl;
  const headerMatch = base64OrDataUrl.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/s);
  if (headerMatch) {
    const mimeExt = headerMatch[1].toLowerCase();
    ext = mimeExt === 'png' ? 'png' : 'jpg';
    pureBase64 = headerMatch[2];
  }

  const dir = getPhotosDir();
  const fileName = `${prefix}_${Date.now()}_${generateId().slice(0, 8)}.${ext}`;
  const destFile = new File(dir, fileName);
  destFile.create({ overwrite: true });
  destFile.write(pureBase64, { encoding: 'base64' });
  return fileName;
}

