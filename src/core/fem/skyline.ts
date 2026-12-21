// Matriz simétrica em perfil ("skyline") e fatoração de Cholesky (3.1, plano §10.8). A rigidez da montagem é esparsa:
// cada esfera só conversa com as vizinhas. Guardando de cada coluna só o trecho entre a primeira linha não nula e a
// diagonal, e numerando os graus de liberdade pela ordem de Cuthill–McKee reversa (vizinhos perto na numeração), a
// fatoração custa ~ n·h² em vez de n³ (h = altura média das colunas).
//
// Armazena a parte de cima (U, com Uᵀ·U = K), coluna por coluna: a coluna j tem as linhas first[j]..j.

export class Skyline {
  readonly n: number;
  readonly first: Int32Array;
  readonly ptr: Int32Array;
  readonly val: Float64Array;
  factored = false;

  /** `first[j]`: menor índice de linha com valor na coluna j (≤ j). */
  constructor(first: Int32Array) {
    this.n = first.length;
    this.first = first;
    this.ptr = new Int32Array(this.n + 1);
    for (let j = 0; j < this.n; j++) this.ptr[j + 1] = this.ptr[j] + (j - first[j] + 1);
    this.val = new Float64Array(this.ptr[this.n]);
  }

  clone(): Skyline {
    const s = new Skyline(this.first);
    s.val.set(this.val);
    return s;
  }

  /** Soma `v` em K(i, j) (simétrica: basta um lado). Fora do perfil, é erro de montagem. */
  add(i: number, j: number, v: number) {
    if (i > j) [i, j] = [j, i];
    const f = this.first[j];
    if (i < f) throw new Error(`fora do perfil: (${i}, ${j})`);
    this.val[this.ptr[j] + i - f] += v;
  }

  get(i: number, j: number): number {
    if (i > j) [i, j] = [j, i];
    const f = this.first[j];
    return i < f ? 0 : this.val[this.ptr[j] + i - f];
  }

  /** y = K·x (antes de fatorar). */
  mul(x: Float64Array, y = new Float64Array(this.n)): Float64Array {
    y.fill(0);
    const { first, ptr, val } = this;
    for (let j = 0; j < this.n; j++) {
      const f = first[j];
      const p = ptr[j] - f;
      let s = 0;
      for (let i = f; i < j; i++) {
        const k = val[p + i];
        s += k * x[i];
        y[i] += k * x[j];
      }
      y[j] += s + val[p + j] * x[j];
    }
    return y;
  }

  /**
   * Cholesky no lugar: K = Uᵀ·U. Devolve false se a matriz não for positiva definida (um pivô ≤ 0): estrutura que
   * vira mecanismo mesmo com a regularização, ou montagem errada.
   */
  factor(): boolean {
    const { first, ptr, val } = this;
    for (let j = 0; j < this.n; j++) {
      const fj = first[j];
      const pj = ptr[j] - fj;
      for (let i = fj; i <= j; i++) {
        const fi = first[i];
        const pi = ptr[i] - fi;
        const k0 = Math.max(fi, fj);
        let s = val[pj + i];
        for (let k = k0; k < i; k++) s -= val[pi + k] * val[pj + k];
        if (i < j) val[pj + i] = s / val[pi + i];
        else {
          if (!(s > 0)) return false;
          val[pj + j] = Math.sqrt(s);
        }
      }
    }
    this.factored = true;
    return true;
  }

  /** Resolve K·x = b com a matriz fatorada (b é copiado). */
  solve(b: Float64Array, x = new Float64Array(this.n)): Float64Array {
    const { first, ptr, val, n } = this;
    if (x !== b) x.set(b);
    // Uᵀ·y = b
    for (let j = 0; j < n; j++) {
      const f = first[j];
      const p = ptr[j] - f;
      let s = x[j];
      for (let i = f; i < j; i++) s -= val[p + i] * x[i];
      x[j] = s / val[p + j];
    }
    // U·x = y
    for (let j = n - 1; j >= 0; j--) {
      const f = first[j];
      const p = ptr[j] - f;
      const xj = (x[j] /= val[p + j]);
      for (let i = f; i < j; i++) x[i] -= val[p + i] * xj;
    }
    return x;
  }
}

/**
 * Ordem de Cuthill–McKee reversa de um grafo (lista de vizinhos): devolve a ordem dos vértices. Cada parte desligada
 * começa num vértice de grau mínimo (aproximação do vértice periférico).
 */
export function rcm(adj: number[][]): number[] {
  const n = adj.length;
  const seen = new Uint8Array(n);
  const order: number[] = [];
  const deg = adj.map((a) => a.length);
  const byDeg = [...Array(n).keys()].sort((a, b) => deg[a] - deg[b]);
  for (const s of byDeg) {
    if (seen[s]) continue;
    // começa pelo mais distante de s (uma volta de busca em largura melhora o perfil)
    let start = s;
    {
      const dist = new Int32Array(n).fill(-1);
      const q = [s];
      dist[s] = 0;
      for (let h = 0; h < q.length; h++) for (const v of adj[q[h]]) if (dist[v] < 0) (dist[v] = dist[q[h]] + 1), q.push(v);
      let far = s;
      for (const v of q) if (dist[v] > dist[far] || (dist[v] === dist[far] && deg[v] < deg[far])) far = v;
      start = far;
    }
    const q = [start];
    seen[start] = 1;
    for (let h = 0; h < q.length; h++) {
      const nb = adj[q[h]].filter((v) => !seen[v]).sort((a, b) => deg[a] - deg[b]);
      for (const v of nb) (seen[v] = 1), q.push(v);
    }
    order.push(...q);
  }
  return order.reverse();
}
