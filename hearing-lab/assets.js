// Immutable source revisions and SHA-256 digests for the opt-in download.
const cdn = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.27.0/dist/';
const revision = '9b61d159a320109a5bbe508ac4fd9b6e1679dfd6';
export const assets = [
  { name: 'ort.wasm.bundle.min.mjs', url: cdn + 'ort.wasm.bundle.min.mjs', bytes: 72799,
    hash: '1db5e1c5cd2b860eed85e6eeff23e2aaa7cffcc407f67093bcc888f631b94ba9' },
  { name: 'ort-wasm-simd-threaded.wasm', url: cdn + 'ort-wasm-simd-threaded.wasm', bytes: 13479978,
    hash: 'd1ab1b94b16a65b29d710d0b587b29e7bed336827577623913479b8afe8113e6' },
  { name: 'online.onnx', url: 'https://raw.githubusercontent.com/fschuh/piano-transcription-engine/' +
      revision + '/assets/models/online_amt_streaming.onnx', bytes: 71955821,
    hash: 'a77be8262d3742ce4d9e7d29146d8b17f5755650a7d2aee952bf5bf5ed190ac4' },
];

export async function verify(asset, data) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  const hex = [...digest].map(n => n.toString(16).padStart(2, '0')).join('');
  if (data.byteLength !== asset.bytes || hex !== asset.hash) throw new Error('File check failed for ' + asset.name);
  return data;
}
