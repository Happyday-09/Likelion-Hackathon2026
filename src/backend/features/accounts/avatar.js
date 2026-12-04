import { RequestError } from '../../shared/request-error.js';

const byteLimit = 128 * 1024;
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const jpegSignature = Buffer.from([0xff, 0xd8, 0xff]);

function matchesFormat(data, type) {
  if (type === 'png') return data.subarray(0, 8).equals(pngSignature);
  if (type === 'jpeg') return data.subarray(0, 3).equals(jpegSignature);
  return data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP' &&
    ['VP8 ', 'VP8L', 'VP8X'].includes(data.toString('latin1', 12, 16));
}

export function profileAvatar(value) {
  if (value === null) return null;
  const match = typeof value === 'string' && /^data:image\/(png|jpeg|webp);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(value);
  if (!match) throw new RequestError(400, 'PNG, JPEG 또는 WebP 이미지를 선택해 주세요.');
  const [, type, encoded] = match;
  const data = Buffer.from(encoded, 'base64');
  if (data.length > byteLimit) throw new RequestError(413, '프로필 사진은 128KB까지 등록할 수 있습니다.');
  if (data.toString('base64') !== encoded || !matchesFormat(data, type)) {
    throw new RequestError(400, '프로필 사진의 파일 형식을 확인해 주세요.');
  }
  return value;
}
