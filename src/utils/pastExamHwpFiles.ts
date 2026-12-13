import manifest from './pastExamHwpManifest.json';

interface HwpManifestEntry {
  bytes: number;
  sha256: string;
  sourceBoardId: string;
}

export interface PastExamHwpFile {
  fileName: string;
  url: string;
  sizeLabel: string;
}

const files: Record<string, HwpManifestEntry | undefined> = manifest;

export function getPastExamHwpFile(pdfFileName: string): PastExamHwpFile | undefined {
  const fileName = pdfFileName.replace(/\.pdf$/, '.hwp');
  const entry = files[fileName];
  if (!entry) return undefined;

  const kilobytes = entry.bytes / 1024;
  const sizeLabel = kilobytes < 1024 ? `${Math.round(kilobytes)} KB` : `${(kilobytes / 1024).toFixed(1)} MB`;
  return { fileName, url: `/original-hwp/v1/${fileName}`, sizeLabel };
}
