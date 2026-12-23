// Senha do ponto: guardamos só um código derivado (PBKDF2 + sal), nunca a senha.
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const bytes = h => new Uint8Array(h.match(/../g).map(x => parseInt(x, 16)));
export async function derivar(pin, sal) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(sal), iterations: 210000 }, k, 256));
}
export async function novaSenha(pin) { const sal = hex(crypto.getRandomValues(new Uint8Array(16))); return { sal, codigo: await derivar(pin, sal), tam: pin.length }; }
export async function confere(pin, p) { return !!(p && p.sal && p.codigo) && (await derivar(pin, p.sal)) === p.codigo; }
