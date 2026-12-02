import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const source = await readFile(require.resolve("hash-wasm/dist/index.esm.js"), "utf8");
const output = new URL("../pages-api/generated/", import.meta.url);
await mkdir(output, { recursive: true });
const names = ["argon2", "blake2b"];
const imports = [];
for (const name of names) {
  const matcher = new RegExp(
    'var name(\\$[\\w]+) = "' + name + '";\\s*var data\\1 = "([A-Za-z0-9+/=]+)"',
  );
  const encoded = matcher.exec(source)?.[2];
  if (!encoded) throw new Error(`Could not find the ${name} WebAssembly module in hash-wasm`);
  await writeFile(new URL(`${name}.wasm`, output), Buffer.from(encoded, "base64"));
  imports.push(`import wasm_${name} from "./${name}.wasm";`);
}
// Pages Workers can instantiate precompiled modules. Runtime compilation from bytes is unavailable.
const browserLoader = /const asm = decodeBase64\(binary\.data\);\s*\/\/[^\r\n]*\s*const promise = WebAssembly\.compile\(asm\.buffer\);/;
if (!browserLoader.test(source)) throw new Error("The hash-wasm module loader changed");
const compiledLoader = 'const promise = compiledModules[binary.name];\n' +
  '                if (!promise) throw new Error("Missing precompiled module: " + binary.name);';
await writeFile(new URL("hash-wasm.mjs", output), [
  ...imports, "const compiledModules = { argon2: wasm_argon2, blake2b: wasm_blake2b };",
  source.replace(browserLoader, compiledLoader),
].join("\n"));
await writeFile(new URL("hash-wasm.d.mts", output), 'export { argon2id, argon2Verify } from "hash-wasm";\n');
