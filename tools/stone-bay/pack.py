"""Pack the CC0 g170 10-block Go model for Stone Bay's single-purpose CPU kernel."""
import gzip
import hashlib
import math
from pathlib import Path
import struct
import sys

MODEL = "kata1-b10c128-s1141046784-d204142634.txt.gz"
SOURCE = "https://media.katagotraining.org/uploaded/networks/models/kata1/" + MODEL
SHA256 = "3d8a24697ba25fe4da39af4c2b6bd405907b0ad8295322f5a550fa2d8fe4a2f4"
DEST = Path(__file__).resolve().parents[2] / "apps/stone-bay/assets/b10c128.bin"


def convert(path):
    if hashlib.sha256(path.read_bytes()).hexdigest() != SHA256:
        raise ValueError("Expected the unmodified model from " + SOURCE)
    with gzip.open(path, "rt", encoding="ascii") as file:
        rows = iter(file.read().splitlines())
    output = bytearray(b"SBG1")

    def expect(*labels):
        for label in labels:
            if next(rows) != str(label):
                raise ValueError(f"Expected {label}")

    def read(n, m=1):
        values = [float(x) for _ in range(m) for x in next(rows).split()]
        if len(values) != n * m:
            raise ValueError("Unexpected tensor shape")
        return values

    def write(values):
        output.extend(struct.pack(f"<{len(values)}f", *values))

    def conv(name, k, inputs, outputs):
        expect(name, k, k, inputs, outputs, 1, 1)
        weights = read(k * inputs * outputs, k)
        if k != 3:
            write(weights)
            return
        # Only compress residual filters. A separate scale for every 32
        # adjacent weights keeps outliers local. Inference uses float32.
        for start in range(0, len(weights), 32):
            block = weights[start:start + 32]
            scale = max(map(abs, block)) / 127 or 1.0
            output.extend(struct.pack("<f32b", scale, *(round(w / scale) for w in block)))

    def linear(name, inputs, outputs):
        expect(name, inputs, outputs)
        write(read(outputs, inputs))

    def bias(name, outputs):
        expect(name, outputs)
        write(read(outputs))

    def norm(name, channels):
        expect(name, channels)
        eps, scaled, shifted = float(next(rows)), int(next(rows)), int(next(rows))
        mean, var = read(channels), read(channels)
        scale = read(channels) if scaled else [1] * channels
        shift = read(channels) if shifted else [0] * channels
        gain = [a / math.sqrt(v + eps) for a, v in zip(scale, var)]
        write(gain)
        write([b - m * a for b, m, a in zip(shift, mean, gain)])
        expect(name.replace("norm", "actv"))

    expect("b10c128-s1141046784-d204142634", 8, 22, 19, "trunk", 10, 128, 128, 96, 32, 32)
    conv("conv1", 5, 22, 128)
    linear("ginputw", 19, 128)
    for index in range(1, 11):
        pooled = index in (5, 8)
        base = f"rconv{index}"
        expect("gpool_block" if pooled else "ordinary_block", base)
        norm(base + "/norm1", 128)
        width = 96 if pooled else 128
        conv(base + ("/w1a" if pooled else "/w1"), 3, 128, width)
        if pooled:
            conv(base + "/w1b", 3, 128, 32)
            norm(base + "/norm1b", 32)
            linear(base + "/w1r", 96, width)
        norm(base + "/norm2", width)
        conv(base + "/w2", 3, width, 128)
    norm("trunk/norm", 128)
    expect("policyhead")
    conv("p1/intermediate_conv/w", 1, 128, 32)
    conv("g1/w", 1, 128, 32)
    norm("g1/norm", 32)
    linear("matmulg2w", 96, 32)
    norm("p1/norm", 32)
    conv("p2/w", 1, 32, 1)
    linear("matmulpass", 96, 1)
    expect("valuehead")
    conv("v1/w", 1, 128, 32)
    norm("v1/norm", 32)
    linear("v2/w", 96, 80)
    bias("v2/b", 80)
    expect("v2/actv")
    linear("v3/w", 80, 3)
    bias("v3/b", 3)
    linear("sv3/w", 80, 4)
    bias("sv3/b", 4)
    conv("vownership/w", 1, 32, 1)
    if any(rows):
        raise ValueError("Unexpected model data")
    return output


if __name__ == "__main__":
    result = convert(Path(sys.argv[1] if len(sys.argv) > 1 else MODEL))
    DEST.write_bytes(result)
    print(f"{DEST.name} {len(result)} bytes, SHA-256 {hashlib.sha256(result).hexdigest()}")
