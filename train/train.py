"""Train the judge on BKSD, check it on people it never saw, then once on the CMU data.

python train.py BKSD_FOLDER CMU_CSV"""
import json, sys, warnings
import numpy as np, jax, jax.numpy as jnp
from data import bksd, cmu

warnings.filterwarnings("ignore", "All-NaN|Mean of empty")  # the last key has no flight
LINES = 5
rng = np.random.default_rng(1)

def logs(x):
    return np.log(np.clip(x, .01, 3))

def features(profile, attempt):
    """profile: lines x keys x 2, attempt: keys x 2, both log seconds, nan = missing.
    Returns keys x 10 and a mask. judge.js has the same code."""
    med = np.nanmedian(profile, 0)
    spread = np.nanmean(np.abs(profile - med), 0)
    d = attempt - med
    ok = ~np.isnan(d)
    d0 = np.where(ok, d, 0); s0 = np.where(ok, np.nan_to_num(spread), 0)
    shift = np.array([np.median(d[ok[:, k], k]) for k in (0, 1)])
    e = np.where(ok, d0 - shift, 0)
    z = np.abs(d0) / (s0 + .08); ze = np.abs(e) / (s0 + .08)
    f = np.hstack([np.abs(d0), np.abs(e), np.minimum(z, 8) / 4, np.minimum(ze, 8) / 4, s0 * 3])
    return f, ok[:, 0]

def disguise(attempt, profile, how, r, pace):
    """What an impostor who is trying does: match the speed, or drift part of the way to the target.
    The speed is matched to one real line of the target (pace), not to the exact median: a perfect zero
    would be a giveaway that no human leaves, and the judge would learn that instead of rhythm."""
    med = np.nanmedian(profile, 0)
    a = attempt + np.nanmedian(pace - med, 0) - np.nanmedian(attempt - med, 0) if how else attempt
    if how == 2:
        a = med + (a - med) * r.uniform(.6, 1)
    return a

def batch(sets, keys, n, r, hows=(0, 1, 2), balanced=True):
    X = np.zeros((n, 16, 10), np.float32); M = np.zeros((n, 16), np.float32); Y = np.zeros(n, np.float32)
    texts = {}
    for k in keys: texts.setdefault(k[0], []).append(k)
    for i in range(n):
        k = keys[r.integers(len(keys))]; a = sets[k]
        s = r.integers(0, len(a) - 30); prof = a[s:s + LINES]
        if i % 2:
            Y[i] = 1; att = a[s + LINES + r.integers(20)]
        else:
            o = k
            while o == k: o = texts[k[0]][r.integers(len(texts[k[0]]))]
            att = disguise(sets[o][r.integers(len(sets[o]))], prof, hows[r.integers(len(hows))], r, a[s + LINES + r.integers(20)])
        f, m = features(prof, att)
        X[i, :len(f)] = f; M[i, :len(f)] = m
    return X, M, Y

def init(r):
    g = lambda a, b: r.normal(0, (2 / a) ** .5, (a, b)).astype(np.float32)
    return [g(10, 16), np.zeros(16, np.float32), g(16, 16), np.zeros(16, np.float32),
            g(16, 12), np.zeros(12, np.float32), g(12, 1) * .1, np.zeros(1, np.float32)]

def net(p, X, M):
    h = jax.nn.relu(X @ p[0] + p[1]); h = jax.nn.relu(h @ p[2] + p[3])
    h = (h * M[..., None]).sum(1) / M.sum(1, keepdims=True)
    return (jax.nn.relu(h @ p[4] + p[5]) @ p[6] + p[7])[:, 0]

def loss(p, X, M, Y):
    o = net(p, X, M)
    return jnp.mean(jax.nn.softplus(o) - Y * o) + 1e-4 * sum((w ** 2).sum() for w in p[::2])

@jax.jit
def step(p, m, v, t, X, M, Y):
    g = jax.grad(loss)(p, X, M, Y)
    m = [.9 * a + .1 * b for a, b in zip(m, g)]; v = [.999 * a + .001 * b * b for a, b in zip(v, g)]
    lr = 3e-3 * jnp.minimum(1, 2 - 2 * t / 4000)
    return [a - lr * (b / (1 - .9 ** t)) / (jnp.sqrt(c / (1 - .999 ** t)) + 1e-8) for a, b, c in zip(p, m, v)], m, v

def fit(sets, keys, seed=0):
    r = np.random.default_rng(seed); X, M, Y = batch(sets, keys, 40000, r)
    p = init(r); m = [np.zeros_like(a) for a in p]; v = m
    for t in range(1, 4001):
        i = r.integers(0, len(Y), 256); p, m, v = step(p, m, v, t, X[i], M[i], Y[i])
    return [np.asarray(a) for a in p]

def manhattan(X, M):
    """The classic baseline: average distance in units of the person's own spread."""
    return -((X[:, :, 4] + X[:, :, 5]) * M).sum(1) / M.sum(1)

def eer(s, y):
    t = np.sort(s); far = np.array([(s[y == 0] >= c).mean() for c in t[::20]]); frr = np.array([(s[y == 1] < c).mean() for c in t[::20]])
    i = np.argmin(abs(far - frr)); return (far[i] + frr[i]) / 2

def report(name, p, sets, keys):
    out = {}
    for label, how in (("not trying", (0,)), ("same speed", (1,))):
        X, M, Y = batch(sets, keys, 12000, np.random.default_rng(9), how)
        s = np.asarray(net(p, X, M))
        out[label] = dict(judge_eer=eer(s, Y), manhattan_eer=eer(manhattan(X, M), Y), owner_pass=(s[Y == 1] > 0).mean(), impostor_pass=(s[Y == 0] > 0).mean())
        print(name, label, {k: round(100 * float(v), 1) for k, v in out[label].items()}, flush=True)
    return out

if __name__ == "__main__":
    B = {k: logs(v) for k, v in bksd(sys.argv[1]).items()}
    people = sorted({k[1] for k in B}); rng.shuffle(people)
    print(len(people), "people,", sum(map(len, B.values())), "lines")
    folds = [int(sys.argv[3])] if len(sys.argv) > 3 else range(5)  # fold 4 is the final fit
    for f in folds:
        if f == 4: continue
        out = set(people[f::4])
        p = fit(B, [k for k in B if k[1] not in out], f)
        report(f"BKSD fold {f}", p, B, [k for k in B if k[1] in out])
    if 4 not in folds: sys.exit()
    p = fit(B, list(B))
    if len(sys.argv) > 2:
        C = {k: logs(v) for k, v in cmu(sys.argv[2]).items()}
        report("CMU (never trained on)", p, C, list(C))
    print(sum(a.size for a in p), "numbers")
    with open("../judge.js", "w") as f:
        f.write("// Made by train/train.py. The whole judge: 665 numbers.\nconst JUDGE = " + json.dumps([np.round(a, 4).tolist() for a in p], separators=(",", ":")) + "\n")
