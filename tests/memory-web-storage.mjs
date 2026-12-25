export function installMemoryWebStorage() {
  const make = () => {
    const data = new Map();
    return {
      getItem: (key) => (data.has(key) ? data.get(key) : null),
      setItem: (key, value) => { data.set(String(key), String(value)); },
      removeItem: (key) => { data.delete(key); },
      clear: () => data.clear(),
      key: (index) => [...data.keys()][index] ?? null,
      get length() { return data.size; },
    };
  };
  const localStorage = make();
  const sessionStorage = make();
  globalThis.localStorage = localStorage;
  globalThis.sessionStorage = sessionStorage;
  globalThis.window = globalThis;
  globalThis.dispatchEvent = () => true;
  globalThis.history = { replaceState() {} };
  if (!globalThis.location) globalThis.location = { href: "https://example.test/app", origin: "https://example.test", pathname: "/app", search: "" };
  return { localStorage, sessionStorage };
}
