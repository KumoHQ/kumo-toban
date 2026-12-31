import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";

export interface VisualDiffResult {
  mismatchPercentage: number;
  diffBuffer: Buffer;
}

export async function compareImages(
  actualBuffer: Buffer,
  referenceBuffer: Buffer,
): Promise<VisualDiffResult> {
  const actual = PNG.sync.read(actualBuffer);
  const reference = PNG.sync.read(referenceBuffer);

  // Resize reference to match actual if dimensions differ
  const width = actual.width;
  const height = actual.height;

  // If reference has different dimensions, create a scaled version
  let refData = reference.data;
  if (reference.width !== width || reference.height !== height) {
    // Simple nearest-neighbor resize
    const resized = new PNG({ width, height });
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const srcX = Math.floor((x / width) * reference.width);
        const srcY = Math.floor((y / height) * reference.height);
        const srcIdx = (srcY * reference.width + srcX) * 4;
        const dstIdx = (y * width + x) * 4;
        resized.data[dstIdx] = reference.data[srcIdx];
        resized.data[dstIdx + 1] = reference.data[srcIdx + 1];
        resized.data[dstIdx + 2] = reference.data[srcIdx + 2];
        resized.data[dstIdx + 3] = reference.data[srcIdx + 3];
      }
    }
    refData = resized.data;
  }

  const diff = new PNG({ width, height });
  const numDiffPixels = pixelmatch(
    actual.data,
    refData,
    diff.data,
    width,
    height,
    { threshold: 0.1 },
  );

  const totalPixels = width * height;
  const mismatchPercentage = (numDiffPixels / totalPixels) * 100;

  return {
    mismatchPercentage,
    diffBuffer: PNG.sync.write(diff),
  };
}

export function findMatchingReference(
  instruction: string,
  referenceImages: { name: string; url: string }[],
): { name: string; url: string } | null {
  const normalizedInstruction = instruction.toLowerCase();

  for (const ref of referenceImages) {
    // Strip extension and normalize
    const refName = ref.name.replace(/\.(png|jpg|jpeg|webp)$/i, "").toLowerCase();
    const refWords = refName.split(/[-_\s]+/);

    // Check if the instruction references this image
    if (
      normalizedInstruction.includes(refName) ||
      refWords.every((word) => normalizedInstruction.includes(word))
    ) {
      return ref;
    }
  }

  // Also check for keywords like "matches the X design" or "verify X design"
  const designMatch = normalizedInstruction.match(
    /(?:match(?:es)?|verify|compare|check)\s+(?:the\s+)?(.+?)\s+design/i,
  );
  if (designMatch) {
    const designName = designMatch[1].toLowerCase();
    for (const ref of referenceImages) {
      const refName = ref.name.replace(/\.(png|jpg|jpeg|webp)$/i, "").toLowerCase();
      if (refName.includes(designName) || designName.includes(refName)) {
        return ref;
      }
    }
  }

  return null;
}
