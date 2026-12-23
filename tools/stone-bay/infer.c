// Fixed-shape CPU inference for the g170 b10c128 network. Single-threaded,
// no external imports. Only the web worker writes the model and input buffers.
#include <wasm_simd128.h>

typedef v128_t Vec;
#define API(name) __attribute__((export_name(#name)))
#define POINTS (19 * 19)
#define WIDTH 128
#define TILES 100
#define BLOCKS 10
#define MODEL_BYTES 3717536
#define FILTER_SIZE (16 * (18 * 128 * 128 + 2 * 96 * 128))

static float model[MODEL_BYTES / 4], filters[FILTER_SIZE];
static float features[POINTS * 22], globals[19], result[2 * POINTS + 8];
static float trunk[POINTS * WIDTH], hidden[POINTS * WIDTH], branch[POINTS * WIDTH];
static float local[POINTS * 32], context[POINTS * 32];
static float patches[16 * TILES * WIDTH], products[16 * TILES * WIDTH];

API(weights) float *weights(void) { return model; }
API(inputs) float *inputs(void) { return features; }
API(params) float *params(void) { return globals; }
API(outputs) float *outputs(void) { return result; }

typedef struct {
    float *norm1, *first, *parallel, *poolNorm, *poolMatrix, *norm2, *second;
} Block;

static Block blocks[BLOCKS];
static float *at, *kernel, *heads;
static float *readFloats(int n) { float *p = at; at += n; return p; }

// Winograd F(2x2,3x3). Transform one dimension of a filter with G.
static inline void filter1d(float a, float b, float c, float *out) {
    out[0] = a;
    out[1] = (a + b + c) * .5f;
    out[2] = (a - b + c) * .5f;
    out[3] = c;
}

// Each block of 32 weights is stored as a scale followed by signed bytes.
// Transform once at load time and pack output channels in groups of eight.
static float *decode(int in, int out) {
    const int plane = in * out;
    float *dst = kernel;
    kernel += 16 * plane;
    for (int i = 0; i < plane; i += 32) {
        float *source[9];
        for (int j = 0; j < 9; j++) source[j] = at + (j * plane + i) / 32 * 9;
        for (int a = 0; a < 32; a++) {
            float w[9], rows[12], col[4];
            for (int j = 0; j < 9; j++)
                w[j] = source[j][0] * ((const signed char *)(source[j] + 1))[a];
            for (int y = 0; y < 3; y++)
                filter1d(w[3*y], w[3*y+1], w[3*y+2], rows + 4*y);
            const int ic = (i+a) / out, oc = (i+a) % out;
            const int offset = (oc / 8 * in + ic) * 8 + oc % 8;
            for (int x = 0; x < 4; x++) {
                filter1d(rows[x], rows[x+4], rows[x+8], col);
                for (int y = 0; y < 4; y++) dst[(4*y+x) * plane + offset] = col[y];
            }
        }
    }
    at += 9 * plane / 32 * 9;
    return dst;
}

API(prepare) int prepare(int bytes) {
    if (bytes != MODEL_BYTES || ((const unsigned *)model)[0] != 0x31474253) return 0;
    at = model + 1 + (25*22 + 19) * WIDTH;
    kernel = filters;
    for (int i = 0; i < BLOCKS; i++) {
        const int pooled = (i == 4 || i == 7);
        const int mid = pooled ? 96 : WIDTH;
        Block *b = blocks + i;
        b->norm1 = readFloats(2*WIDTH);
        b->first = decode(WIDTH, mid);
        if (pooled) {
            b->parallel = decode(WIDTH, 32);
            b->poolNorm = readFloats(2*32);
            b->poolMatrix = readFloats(3*32 * mid);
        }
        b->norm2 = readFloats(2*mid);
        b->second = decode(mid, WIDTH);
    }
    heads = at;
    return kernel == filters + FILTER_SIZE && heads < model + MODEL_BYTES / 4;
}

static inline Vec load(const float *p) { return wasm_v128_load(p); }
static inline void store(float *p, Vec v) { wasm_v128_store(p, v); }
static inline Vec zero(void) { return wasm_f32x4_splat(0); }
static inline Vec add(Vec a, Vec b) { return wasm_f32x4_add(a,b); }
static inline Vec sub(Vec a, Vec b) { return wasm_f32x4_sub(a,b); }
static inline Vec mul(Vec a, Vec b) { return wasm_f32x4_mul(a,b); }

// Each input patch spans two adjacent outputs plus a one-cell halo.
static void transform(const float *src, int n, int width, int tiles) {
    const int side = (n+1)/2, stride = tiles * width;
    for (int ty = 0; ty < side; ty++) for (int tx = 0; tx < side; tx++) {
        const int offset = (ty * side + tx) * width;
        for (int c = 0; c < width; c += 4) {
            Vec row[4][4];
            for (int j = 0; j < 4; j++) {
                Vec v[4];
                int y = ty*2 + j - 1;
                for (int i = 0; i < 4; i++) {
                    int x = tx*2 + i - 1;
                    v[i] = (x < 0 || y < 0 || x >= n || y >= n) ? zero() : load(src + (y*n+x)*width+c);
                }
                row[j][0] = sub(v[0], v[2]);
                row[j][1] = add(v[1], v[2]);
                row[j][2] = sub(v[2], v[1]);
                row[j][3] = sub(v[1], v[3]);
            }
            for (int i = 0; i < 4; i++) {
                float *p = patches + i * stride + offset + c;
                store(p,           sub(row[0][i], row[2][i]));
                store(p+4*stride,  add(row[1][i], row[2][i]));
                store(p+8*stride,  sub(row[2][i], row[1][i]));
                store(p+12*stride, sub(row[1][i], row[3][i]));
            }
        }
    }
}

// Multiply four tiles by eight output channels at a time. The residual
// convolutions have 32/96/128 channels, so there are no partial vectors.
static void multiply(const float *w, int tiles, int in, int out) {
    for (int k = 0; k < 16; k++) for (int j = 0; j < out; j += 8) {
        for (int i = 0; i < tiles; i += 4) {
            const float *a = patches + (k*tiles + i)*in;
            Vec p0 = zero(), p1 = zero(), p2 = zero(), p3 = zero();
            Vec q0 = zero(), q1 = zero(), q2 = zero(), q3 = zero();
            for (int c = 0; c < in; c++) {
                Vec lo = load(w+c*8), hi = load(w+c*8+4);
                Vec x = wasm_v128_load32_splat(a+c);
                p0 = add(p0,mul(lo,x)); q0 = add(q0,mul(hi,x));
                x = wasm_v128_load32_splat(a+c+in);
                p1 = add(p1,mul(lo,x)); q1 = add(q1,mul(hi,x));
                x = wasm_v128_load32_splat(a+c+in*2);
                p2 = add(p2,mul(lo,x)); q2 = add(q2,mul(hi,x));
                x = wasm_v128_load32_splat(a+c+in*3);
                p3 = add(p3,mul(lo,x)); q3 = add(q3,mul(hi,x));
            }
            float *d = products + (k*tiles + i)*out+j;
            store(d,p0);       store(d+4,q0);
            store(d+out,p1);   store(d+out+4,q1);
            store(d+out*2,p2); store(d+out*2+4,q2);
            store(d+out*3,p3); store(d+out*3+4,q3);
        }
        w += in*8;
    }
}

static void conv(const float *w, int n, int tiles, int in, int out, float *dst, int residual) {
    multiply(w, tiles, in, out);
    const int side = (n+1)/2, stride = tiles * out;
    for (int ty = 0; ty < side; ty++) for (int tx = 0; tx < side; tx++) {
        const int offset = (ty * side + tx) * out;
        for (int c = 0; c < out; c += 4) {
            Vec row[4][2];
            for (int j = 0; j < 4; j++) {
                const float *p = products + offset + 4*j*stride + c;
                Vec a = load(p), b = load(p+stride), d = load(p+2*stride), e = load(p+3*stride);
                row[j][0] = add(a,add(b,d));
                row[j][1] = sub(sub(b,d),e);
            }
            for (int i = 0; i < 2 && tx*2+i < n; i++) {
                float *p = dst + (ty*2*n + tx*2+i)*out + c;
                Vec v = add(row[0][i],add(row[1][i],row[2][i]));
                store(p, residual ? add(load(p), v) : v);
                if (ty*2+1 < n) {
                    p += out*n;
                    v = sub(sub(row[1][i],row[2][i]),row[3][i]);
                    store(p,residual ? add(load(p), v) : v);
                }
            }
        }
    }
}

static inline void plusScaled(float *dst, float x, const float *w, int out) {
    Vec v = wasm_f32x4_splat(x);
    for (int j = 0; j < out; j+=4) store(dst+j, add(load(dst+j),mul(v,load(w+j))));
}

static void project(const float *src, const float *matrix, float *dst, int count, int in, int out) {
    for (int p = 0; p < count; p++) {
        for (int j = 0; j < out; j+=4) store(dst+j,zero());
        for (int i = 0; i < in; i++) plusScaled(dst, src[i], matrix+i*out, out);
        src += in;
        dst += out;
    }
}

static float dot(const float *src, const float *matrix, int count, int step) {
    float sum = 0;
    for (int i = 0; i < count; i++) sum += src[i] * matrix[i*step];
    return sum;
}

static void normalize(const float *src, const float *norm, const float *shift, float *dst, int count, int width) {
    for (int p = 0; p < count; p++) {
        for (int c = 0; c < width; c+=4) {
            Vec s = load(src+c);
            if (shift) s = add(s,load(shift+c));
            s = add(mul(s,load(norm+c)),load(norm+c+width));
            store(dst+c,wasm_f32x4_pmax(s,zero()));
        }
        src += width;
        dst += width;
    }
}

static void pool(const float *src, int n, float *dst, int valueHead) {
    const float factor = (n-14)*.1f;
    for (int j = 0; j < 32; j++) {
        float sum = 0, peak = 0;
        for (int p = 0; p < n*n; p++) {
            float x = src[p*32+j];
            sum += x;
            if (x > peak) peak = x;
        }
        float mean = sum / (n*n);
        dst[j] = mean;
        dst[j+32] = mean * factor;
        dst[j+64] = valueHead ? mean * (factor*factor-.1f) : peak;
    }
}

// The first layer has binary features. Skip the zero entries instead of
// materializing all 5x5 neighbourhoods.
static void initial(int n) {
    float base[WIDTH];
    project(globals,model+1+25*22*WIDTH,base,1,19,WIDTH);
    for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) {
        float *dst = trunk+(y*n+x)*WIDTH;
        for (int c = 0; c < WIDTH; c+=4) store(dst+c,load(base+c));
        for (int j = 0; j < 5; j++) for (int i = 0; i < 5; i++) {
            int xx = x+i-2, yy = y+j-2;
            if (xx < 0 || yy < 0 || xx >= n || yy >= n) continue;
            const float *src = features+(yy*n+xx)*22;
            const float *w = model+1+(j*5+i)*22*WIDTH;
            for (int k = 0; k < 22; k++)
                if (src[k]) plusScaled(dst,1,w+k*WIDTH,WIDTH);
        }
    }
}

API(run) int run(int n) {
    if (!heads || (n != 9 && n != 13 && n != 19)) return 0;
    const int side = (n+1)/2, tiles = (side*side + 3) & ~3, count = n*n;
    float pooled[96], shift[96], value[80];
    initial(n);
    for (int i = 0; i < BLOCKS; i++) {
        Block *b = blocks+i;
        const int mid = b->parallel ? 96 : WIDTH;
        normalize(trunk,b->norm1,0,hidden,count,WIDTH);
        transform(hidden,n,WIDTH,tiles);
        conv(b->first,n,tiles,WIDTH,mid,branch,0);
        if (b->parallel) {
            conv(b->parallel,n,tiles,WIDTH,32,context,0);
            normalize(context,b->poolNorm,0,context,count,32);
            pool(context,n,pooled,0);
            project(pooled,b->poolMatrix,shift,1,96,mid);
        }
        normalize(branch,b->norm2,b->parallel ? shift : 0,hidden,count,mid);
        transform(hidden,n,mid,tiles);
        conv(b->second,n,tiles,mid,WIDTH,trunk,1);
    }

    // Policy: one logit per intersection, followed by pass.
    at = heads;
    normalize(trunk,readFloats(2*WIDTH),0,trunk,count,WIDTH);
    project(trunk,readFloats(WIDTH*32),local,count,WIDTH,32);
    project(trunk,readFloats(WIDTH*32),context,count,WIDTH,32);
    normalize(context,readFloats(64),0,context,count,32);
    pool(context,n,pooled,0);
    project(pooled,readFloats(96*32),shift,1,96,32);
    normalize(local,readFloats(64),shift,local,count,32);
    const float *policy = readFloats(32);
    for (int i = 0; i < count; i++) result[i] = dot(local+i*32,policy,32,1);
    result[count] = dot(pooled,readFloats(96),96,1);

    // Value: win/loss/no-result, four score features and spatial ownership.
    project(trunk,readFloats(WIDTH*32),context,count,WIDTH,32);
    normalize(context,readFloats(64),0,context,count,32);
    pool(context,n,pooled,1);
    project(pooled,readFloats(96*80),value,1,96,80);
    const float *bias = readFloats(80);
    for (int i = 0; i < 80; i++) {
        float v = value[i]+bias[i];
        value[i] = v > 0 ? v : 0;
    }
    float *out = result + count + 1;
    for (int width = 3; width <= 4; width++) {
        const float *matrix = readFloats(width*80);
        bias = readFloats(width);
        for (int j = 0; j < width; j++) *out++ = dot(value,matrix+j,80,width) + bias[j];
    }
    const float *ownership = readFloats(32);
    for (int i = 0; i < count; i++) out[i] = dot(context+i*32,ownership,32,1);
    return at == model + MODEL_BYTES / 4;
}
