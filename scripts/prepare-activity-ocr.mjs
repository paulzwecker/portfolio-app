import { copyFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const web = new URL("../apps/web/", import.meta.url);
const require = createRequire(new URL("package.json", web));
const destination = fileURLToPath(new URL("public/activity-ocr/vendor/", web));

export async function prepareActivityOcr() {
  await mkdir(destination, { recursive: true });
  // Only the LSTM core matching the device is fetched by the browser. The
  // wasm.js distributions embed the binary and work on non-SIMD devices too.
  const paths = [
    "tesseract.js/dist/tesseract.min.js",
    "tesseract.js/dist/tesseract.min.js.LICENSE.txt",
    "tesseract.js/dist/worker.min.js",
    "tesseract.js/dist/worker.min.js.LICENSE.txt",
    "tesseract.js/LICENSE.md",
    "tesseract.js-core/LICENSE",
    ...["", "-simd", "-relaxedsimd"].map(
      (variant) => `tesseract.js-core/tesseract-core${variant}-lstm.wasm.js`,
    ),
    ...["deu", "eng"].map(
      (language) =>
        `@tesseract.js-data/${language}/4.0.0_best_int/${language}.traineddata.gz`,
    ),
  ];
  await Promise.all(
    paths.map((source) =>
      copyFile(
        require.resolve(source),
        path.join(destination, path.basename(source)),
      ),
    ),
  );
}
