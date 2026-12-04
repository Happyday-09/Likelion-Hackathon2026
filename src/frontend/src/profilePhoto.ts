const formats = ['image/jpeg', 'image/png', 'image/webp'];

async function imageFormat(file: File) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => byte === bytes[i])) return 'image/png';
  const text = String.fromCharCode(...bytes);
  if (text.startsWith('RIFF') && text.slice(8) === 'WEBP') return 'image/webp';
  return null;
}

export async function resizeProfilePhoto(file: File) {
  const format = await imageFormat(file);
  if (!format || (file.type && (!formats.includes(file.type) || file.type !== format))) {
    throw new Error('PNG, JPEG 또는 WebP 사진을 선택해 주세요.');
  }
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = Math.min(side, 256);
    const context = canvas.getContext('2d');
    if (!context || !side) throw new Error();
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
    const result = canvas.toDataURL('image/jpeg', 0.86);
    if (!result.startsWith('data:image/jpeg;base64,') || result.length > 128 * 1024 * 4 / 3) throw new Error();
    return result;
  } catch {
    throw new Error('사진을 읽을 수 없습니다. 다른 이미지 파일을 선택해 주세요.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
