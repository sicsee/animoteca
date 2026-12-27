// crypto.randomUUID só existe em secure context (HTTPS ou localhost).
// Acessando pelo IP da rede local (http://192.168.x.x:3000), ele é
// undefined e o @neon/auth quebra ao importar (gera um ID de aba com
// crypto.randomUUID() no carregamento do módulo).
// Este polyfill precisa ser importado ANTES de "@neon/auth/next".
// O UUID gerado aqui é só um identificador não-secreto; usamos
// crypto.getRandomValues (disponível também fora de secure context)
// e Math.random apenas como último recurso.
if (typeof globalThis.crypto !== "undefined" && typeof globalThis.crypto.randomUUID !== "function") {
  globalThis.crypto.randomUUID = () => {
    const bytes = new Uint8Array(16);
    if (typeof globalThis.crypto.getRandomValues === "function") {
      globalThis.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i += 1) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40; // versão 4
    bytes[8] = (bytes[8] & 0x3f) | 0x80; // variante RFC 4122
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}` as `${string}-${string}-${string}-${string}-${string}`;
  };
}

export {};
