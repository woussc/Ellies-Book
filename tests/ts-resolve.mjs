export async function resolve(specifier, context, nextResolve) {
  try {
    return await nextResolve(specifier, context);
  } catch (error) {
    if (specifier.startsWith(".") && !/\.[a-z0-9]+$/i.test(specifier)) {
      for (const ext of [".ts", ".tsx", ".mjs", ".js"]) {
        try { return await nextResolve(specifier + ext, context); }
        catch { /* try the next extension */ }
      }
    }
    throw error;
  }
}
