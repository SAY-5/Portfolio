import { readFile } from 'node:fs/promises';
import ts from 'typescript';

let copies = 0;

// Transpiles one TypeScript file (path from the repo root) and imports it.
// Only type imports are allowed in that file: a data: URL module cannot
// resolve relative imports. With `fresh`, the caller gets a new copy with its
// own module state instead of the cached one.
export async function importTypeScript(pathFromRoot, { fresh = false } = {}) {
  const source = await readFile(new URL(`../../${pathFromRoot}`, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  const code = fresh ? `${outputText}\n// copy ${++copies}\n` : outputText;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}
