export function requestIdForMemory(): string {
  // A submission identifier needs uniqueness even outside secure browser contexts.
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
}
