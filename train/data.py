"""Load the two public data sets as {(text, person): array of lines x keys x 2 (hold, flight in seconds)}.
Flight is key down to next key down; the last key has none (nan)."""
import glob, re
import numpy as np, pandas as pd

def _cut(frame, holds, flights):
    h = frame[holds].to_numpy(float); f = frame[flights].to_numpy(float)
    f = np.hstack([f, np.full((len(f), 1), np.nan)])
    return np.stack([h, f], 2)

def bksd(folder):
    """github.com/ntwaijry/BKSD (MIT), unzipped into folder/pe and folder/pw."""
    out = {}
    for text in ("pe", "pw"):
        for path in sorted(glob.glob(f"{folder}/{text}/*.csv")):
            d = pd.read_csv(path)
            d = d.apply(pd.to_numeric, errors="coerce").assign(user=d.user) if d.dtypes.eq(object).sum() > 1 else d
            who = re.sub(r"\D", "", str(d.user.iloc[0]))
            holds = [c for c in d if c.startswith("H.")]
            flights = [c for c in d if c.startswith("DD.")]
            x = _cut(d, holds, flights) / 1000
            out[(text, who)] = x[~np.isnan(x[:, :, 0]).any(1)]
    return out

def cmu(path):
    """Killourhy and Maxion 2009. Only used for testing."""
    d = pd.read_csv(path)
    holds = [c for c in d if c.startswith("H.")]
    flights = [c for c in d if c.startswith("DD.")]
    return {("cmu", s): _cut(g, holds, flights) for s, g in d.groupby("subject")}
