export function downloadPaletteFile(blob: Blob, filename: string) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  try {
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    // Give mobile Safari time to start reading from the URL.
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}
