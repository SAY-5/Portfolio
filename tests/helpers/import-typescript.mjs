import { readFile } from 'node:fs/promises';
import ts from 'typescript';

// Transpiles one TypeScript file (path from the repo root) and imports it.
// Only type imports are allowed in that file: a data: URL module cannot
// resolve relative imports.
export async function importTypeScript(pathFromRoot) {
  const source = await readFile(new URL(`../../${pathFromRoot}`, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}
