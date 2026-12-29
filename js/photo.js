// 写真を端末内に保存しやすい大きさ（長辺 1280px の JPEG）に整える

const MAX_EDGE = 1280;
const QUALITY = 0.82;

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('この画像は読み込めませんでした'));
    img.src = url;
  });
}

export async function fileToPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY));
    if (!blob) throw new Error('写真を変換できませんでした');
    return { bytes: await blob.arrayBuffer(), type: 'image/jpeg', width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function photoToUrl(photo) {
  return URL.createObjectURL(new Blob([photo.bytes], { type: photo.type || 'image/jpeg' }));
}
