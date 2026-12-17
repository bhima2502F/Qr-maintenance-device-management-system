const crypto = require('crypto');
const QRCode = require('qrcode');

/**
 * Generates a unique QR token for a device.
 */
function generateQrToken(assetTag = '') {
  const cleanTag = String(assetTag || 'DEV')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 10) || 'DEV';
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `QR-${cleanTag}-${rand}`;
}

/**
 * Builds the scannable deep-link URL encoded into a device QR code.
 */
function buildScanUrl(qrToken, baseUrl) {
  const origin = (baseUrl || process.env.APP_BASE_URL || 'http://localhost:4000').replace(/\/+$/, '');
  return `${origin}/?scan=${encodeURIComponent(qrToken)}`;
}

/**
 * Extracts a QR token from either a raw token string or a scanned URL (?scan=...).
 */
function extractQrToken(rawValue) {
  const trimmed = String(rawValue || '').trim();
  if (!trimmed) return '';

  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const parsed = new URL(trimmed);
      const fromQuery = parsed.searchParams.get('scan') || parsed.searchParams.get('token');
      if (fromQuery) return fromQuery.trim();
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts.length > 0) return parts[parts.length - 1].trim();
    }
  } catch {
    // Fall back to raw token string
  }

  return trimmed;
}

/**
 * Generates a PNG data URL and SVG string for a device QR token.
 */
async function generateQrAssets(qrToken, baseUrl) {
  const scanUrl = buildScanUrl(qrToken, baseUrl);
  const dataUrl = await QRCode.toDataURL(scanUrl, {
    width: 320,
    margin: 2,
    color: {
      dark: '#0f172a',
      light: '#ffffff'
    },
    errorCorrectionLevel: 'M'
  });

  const svg = await QRCode.toString(scanUrl, {
    type: 'svg',
    margin: 2,
    color: {
      dark: '#0f172a',
      light: '#ffffff'
    },
    errorCorrectionLevel: 'M'
  });

  return { qrToken, scanUrl, dataUrl, svg };
}

module.exports = {
  generateQrToken,
  buildScanUrl,
  extractQrToken,
  generateQrAssets
};
