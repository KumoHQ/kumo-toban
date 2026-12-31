// convex-test needs every function module; bun has no import.meta.glob.
// The two dots in this file's name keep Convex from deploying it.
export const modules: Record<string, () => Promise<any>> = {};
for (const path of new Bun.Glob("**/*.{ts,js}").scanSync(import.meta.dir)) {
  if (!/\.(test|setup|d)\.ts$/.test(path)) modules[`./${path}`] = () => import(`./${path}`);
}
